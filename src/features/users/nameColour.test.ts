import { identity, TONE_HEX } from "@pufferblow/spines";
import { describe, expect, it } from "vitest";
import { nameColour } from "./nameColour";

const user = (over = {}) => ({ user_id: "u1", username: "bo", origin_server: "localhost:7575", profile_settings: null, avatar_url: null, ...over }) as never;
const fromHandle = identity("bo@localhost:7575").hex;

describe("nameColour", () => {
  it("follows the colour the person chose over their avatar", () => {
    expect(nameColour(user({ profile_settings: { tone: "sky" }, avatar_url: "/assets/avatars/pb-avatar-happy-coral.svg" }))).toBe(TONE_HEX.sky);
  });
  it("matches the default avatar the server gave them", () => {
    expect(nameColour(user({ avatar_url: "/assets/avatars/pb-avatar-happy-coral.svg" }))).toBe(TONE_HEX.coral);
    expect(nameColour(user({ avatar_url: "http://far.example/assets/avatars/pb-avatar-wink-violet.png?v=2" }))).toBe(TONE_HEX.violet);
  });
  it("matches the fish the client draws when there is no avatar", () => {
    expect(nameColour(user())).toBe(identity("u1").hex);
  });
  it("uses the handle's colour beside a grey avatar or an uploaded picture", () => {
    expect(nameColour(user({ avatar_url: "/assets/avatars/pb-avatar-happy-slate.svg" }))).toBe(fromHandle);
    expect(nameColour(user({ avatar_url: "/storage/me.png" }))).toBe(fromHandle);
  });
});
