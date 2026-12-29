import { T } from '../context/PrefsContext.jsx';

/** Camera-quality hint codes (see quality.js) -> message (translate with t()). */
export const HINT_TEXT = {
  no_person: T('I cannot see you. Please step into view of the camera.'),
  move_into_frame: T('Move so your arms and upper body are fully in the picture.'),
  step_back: T('Step back a little so your whole body is in the picture.'),
  step_closer: T('Step a little closer to the camera.'),
  more_light: T('The room looks dark. Please turn on a light or face a window.'),
};
