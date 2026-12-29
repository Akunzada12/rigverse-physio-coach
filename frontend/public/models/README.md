# Pose model (optional)

Put the MediaPipe pose model files here **before building** to make the app fully self-hosted:

- `pose_landmarker_lite.task`  (default, fastest)
- `pose_landmarker_full.task`  (more accurate, slower; chosen in Settings → model quality)

`npm run build` and the Docker build try to download the lite model into this folder automatically.
If that download is blocked (corporate proxy, offline build), the build still succeeds and the app falls
back to fetching the model in the browser from `https://storage.googleapis.com/mediapipe-models/...`
(allowed by the Content-Security-Policy). Without internet access on the patient's device AND without a
file here, pose detection cannot start.

Official download URL (lite):
https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task
