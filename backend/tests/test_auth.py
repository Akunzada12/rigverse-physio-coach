from conftest import unique_email


def test_register_login_me_logout(register, new_client):
    c, me = register("patient")
    assert me["role"] == "patient" and me["patient_id"]
    assert c.get("/api/auth/me").json()["email"] == me["email"]
    cookie = c.cookies.get("animated_token")
    assert cookie
    # Bearer header works as an alternative to the cookie
    other = new_client()
    assert other.get("/api/auth/me").status_code == 401
    assert other.get("/api/auth/me", headers={"Authorization": f"Bearer {cookie}"}).status_code == 200
    c.post("/api/auth/logout")
    assert c.get("/api/auth/me").status_code == 401


def test_cookie_is_httponly_samesite_strict(new_client):
    c = new_client()
    r = c.post("/api/auth/register", json={"name": "Cookie Test", "email": unique_email(), "password": "longenough1"})
    header = r.headers["set-cookie"].lower()
    assert "httponly" in header and "samesite=strict" in header
    assert "secure" not in header  # plain http in tests; 'auto' mode only sets Secure on https


def test_cookie_secure_on_https_proxy(new_client):
    c = new_client()
    r = c.post("/api/auth/register", json={"name": "Cookie Test", "email": unique_email(), "password": "longenough1"},
               headers={"x-forwarded-proto": "https"})
    assert "secure" in r.headers["set-cookie"].lower()


def test_duplicate_email_and_case_insensitive(register, new_client):
    c, me = register("patient")
    r = new_client().post("/api/auth/register", json={"name": "Dup", "email": me["email"].upper(), "password": "longenough1"})
    assert r.status_code == 409


def test_password_rules(new_client):
    c = new_client()
    base = {"name": "Pw Test", "email": unique_email()}
    assert c.post("/api/auth/register", json={**base, "password": "short"}).status_code == 422
    assert c.post("/api/auth/register", json={**base, "password": "x" * 73}).status_code == 422
    assert c.post("/api/auth/register", json={**base, "password": "é" * 40}).status_code == 422  # 80 bytes > 72
    assert c.post("/api/auth/register", json={**base, "password": "x" * 72}).status_code == 201


def test_therapist_registration_requires_invite(new_client):
    c = new_client()
    body = {"name": "Dr Test", "email": unique_email("t"), "password": "longenough1", "role": "therapist"}
    assert c.post("/api/auth/register", json=body).status_code == 403
    assert c.post("/api/auth/register", json={**body, "invite_code": "wrong"}).status_code == 403
    r = c.post("/api/auth/register", json={**body, "invite_code": "invite-123"})
    assert r.status_code == 201 and len(r.json()["therapist_code"]) == 6


def test_patient_links_with_therapist_code_and_can_unlink(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"].lower())
    assert pme["linked_therapist"] == "Test User"
    assert any(p["patient_id"] == pme["patient_id"] for p in tc.get("/api/therapist/dashboard").json()["patients"])
    assert pc.post("/api/auth/unlink-therapist").json()["linked_therapist"] is None
    assert not any(p["patient_id"] == pme["patient_id"] for p in tc.get("/api/therapist/dashboard").json()["patients"])
    assert pc.post("/api/auth/link-therapist", json={"therapist_code": "ZZZZZZ"}).status_code == 400


def test_unknown_therapist_code_rejected_on_register(new_client):
    r = new_client().post("/api/auth/register", json={"name": "Pat", "email": unique_email(), "password": "longenough1",
                                                       "therapist_code": "NOPE99"})
    assert r.status_code == 400


def test_login_failures_and_rate_limit(register, new_client):
    _, me = register("patient")
    c = new_client()
    assert c.post("/api/auth/login", json={"email": me["email"], "password": "wrong-password"}).status_code == 401
    assert c.post("/api/auth/login", json={"email": "nobody@example.com", "password": "whatever12"}).status_code == 401
    codes = [c.post("/api/auth/login", json={"email": me["email"], "password": "bad-password"}).status_code for _ in range(12)]
    assert 429 in codes
    # even the right password is refused while limited
    assert c.post("/api/auth/login", json={"email": me["email"], "password": "correct horse 9"}).status_code == 429


def test_tampered_token_rejected(new_client):
    r = new_client().get("/api/auth/me", headers={"Authorization": "Bearer not.a.token"})
    assert r.status_code == 401
