# 3D assets

The cartoon instructor is **built in code** (`frontend/src/three-animation/cartoonRig.js`): a toon-shaded
character made from primitive shapes with outlines, a chair, a floor and glowing joint markers. There are no
model files to ship, so nothing needs to be placed in this folder.

Loading a designed character (GLB/glTF with a skeleton) is **not implemented**. To add one later, replace the
body of `buildRig()` in `cartoonRig.js` with a loader that returns the same `rig.parts` structure
(`arm[side].{upper,elbow}`, `leg[side].{thigh,knee,foot}`, `markers`) and keep `solveFK` / `setPosture` as they are.
Free rigged characters can be taken from sources such as Mixamo or Quaternius, but check each licence.
