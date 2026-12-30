// The three character bodies. Only bone lengths, head size and clothing differ: every body is posed by the SAME joint
// angles, and nothing in src/engine (measuring, counting, comparing) ever reads these numbers.
// Shoulder and hip half-widths must stay equal to each other (see BODY in engine/skeleton.js), otherwise the angle
// shoulder-hip-knee would no longer equal the commanded angle.
import { BODY } from '../engine/skeleton.js';

export const CHARACTERS = {
  standard: {
    body: BODY,
    look: { skin: 0xe8a57e, hair: 0x2c211c, shirt: 0x1c9485, pants: 0x35507a, shoes: 0xe9edf2, trim: 0xf2f5f7, hairStyle: 'short' },
  },
  long: {
    body: { ...BODY, halfWidth: 0.15, torso: 0.5, neck: 0.19, headR: 0.15, upperArm: 0.4, foreArm: 0.37, thigh: 0.56, shank: 0.56, footLen: 0.23 },
    look: { skin: 0xb9774f, hair: 0x191413, shirt: 0xd9872b, pants: 0x2f3d55, shoes: 0xe9edf2, trim: 0xf7e3c4, hairStyle: 'bun' },
  },
  short: {
    body: { ...BODY, halfWidth: 0.17, torso: 0.4, neck: 0.12, headR: 0.29, upperArm: 0.23, foreArm: 0.21, thigh: 0.27, shank: 0.27, footLen: 0.18 },
    look: { skin: 0xf3c19c, hair: 0x8a4a23, shirt: 0x5b6bb0, pants: 0x3d4656, shoes: 0xe9edf2, trim: 0xdfe4f7, hairStyle: 'tuft' },
  },
};
export const CHARACTER_IDS = Object.keys(CHARACTERS);
/** The id of the body that is really drawn: an unknown choice falls back to the standard one. */
export const characterIdOf = (id) => (CHARACTER_IDS.includes(id) ? id : 'standard');
export const characterOf = (id) => CHARACTERS[characterIdOf(id)];

/** Standing height of a body in scene units (used only to frame the camera). */
export const bodyHeight = (B) => B.ankleH + B.shank + B.thigh + B.torso + B.neck + 2 * B.headR;
