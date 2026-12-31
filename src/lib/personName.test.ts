import { describe, expect, it } from "vitest";
import { peerHandle } from "../features/dms/api";
import { elsewhere, ownHandles, personAddress, personHandle, personName } from "./personName";

const kept = { username: "fedi_ada_eed6e28d7e", host: "reef.example" };

describe("people from other servers", () => {
  it("go by the name they have on their own server", () => {
    expect(personName(kept, "home.example")).toBe("ada");
    expect(personAddress(kept, "home.example")).toBe("ada@reef.example");
    expect(elsewhere(kept.host, "home.example")).toBe("@reef.example");
  });

  it("cannot be impersonated by a local name of the same shape", () => {
    expect(personName({ ...kept, host: "home.example" }, "home.example")).toBe(kept.username);
    expect(elsewhere("home.example", "home.example")).toBeNull();
  });

  it("are mentioned by address, and people here by name", () => {
    expect(personHandle(kept, "home.example")).toBe("ada@reef.example");
    expect(personHandle({ ...kept, host: "home.example" }, "home.example")).toBe(kept.username);
    expect(personHandle({ username: "grace", host: "home.example" }, "home.example")).toBe("grace");
    expect(ownHandles({ username: kept.username, origin_server: kept.host })).toEqual(new Set([kept.username, "ada@reef.example"]));
  });

  it("are written to under the name this server keeps, and by address when it doesn't know them", () => {
    expect(peerHandle(kept, "home.example")).toBe(kept.username);
    expect(peerHandle({ username: "zed", host: "reef.example" }, "home.example")).toBe("zed@reef.example");
    expect(peerHandle({ username: "grace", host: "home.example" }, "home.example")).toBe("grace");
  });
});
