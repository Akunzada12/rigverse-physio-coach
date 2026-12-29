def test_spa_fallback_for_client_routes(client):
    r = client.get("/")
    assert r.status_code == 200 and "<title>spa</title>" in r.text
    r = client.get("/patient/session")  # a React Router path
    assert r.status_code == 200 and "<title>spa</title>" in r.text
    assert r.headers["cache-control"] == "no-cache"


def test_assets_and_models_served_with_cache_headers(client):
    r = client.get("/assets/app.js")
    assert r.status_code == 200 and "immutable" in r.headers["cache-control"]
    r = client.get("/models/pose.task")
    assert r.status_code == 200 and r.content == b"\x00\x01"


def test_missing_model_or_asset_is_404_not_index_html(client):
    for path in ("/models/missing.task", "/mediapipe/wasm/vision_wasm_internal.wasm", "/assets/nope.js", "/audio/ur/x.mp3",
                 "/favicon-missing.ico"):
        r = client.get(path)
        assert r.status_code == 404, path
        assert "<title>spa</title>" not in r.text


def test_unknown_api_path_is_json_404(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and r.headers["content-type"].startswith("application/json")


def test_path_traversal_blocked(client):
    for p in ("/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/assets/../../secret.txt"):
        r = client.get(p)
        assert "TOP-SECRET" not in r.text, p


def test_security_headers_present(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    h = r.headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
    assert h["referrer-policy"] == "no-referrer" and h["cache-control"] == "no-store"
    csp = h["content-security-policy"]
    assert "'wasm-unsafe-eval'" in csp  # required by MediaPipe WebAssembly
    assert "script-src 'self' 'wasm-unsafe-eval'" in csp and "'unsafe-eval'" not in csp.replace("'wasm-unsafe-eval'", "")
    assert "frame-ancestors 'none'" in csp and "storage.googleapis.com" in csp
    assert "camera=(self)" in h["permissions-policy"]
    assert "strict-transport-security" not in h
    r = client.get("/api/health", headers={"x-forwarded-proto": "https"})
    assert "strict-transport-security" in r.headers


def test_oversized_body_rejected(client):
    r = client.post("/api/auth/login", content=b"x" * 10, headers={"content-length": "5000000", "content-type": "application/json"})
    assert r.status_code == 413
