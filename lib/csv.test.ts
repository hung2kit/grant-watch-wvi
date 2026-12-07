import { describe, expect, it } from "vitest";
import { nameFromUrl, parseCsv, pickNameUrl } from "./csv";

describe("parseCsv", () => {
  it("reads name and url columns", () => {
    const { rows } = parseCsv("name,url\nEU Portal,https://ec.europa.eu/grants\n");
    expect(pickNameUrl(rows[0]!)).toEqual({ name: "EU Portal", url: "https://ec.europa.eu/grants" });
  });

  it("accepts address as url alias and quoted commas", () => {
    const { rows } = parseCsv('Name,Address\n"Gates, Foundation",https://gatesfoundation.org/grants\n');
    expect(pickNameUrl(rows[0]!)).toEqual({
      name: "Gates, Foundation",
      url: "https://gatesfoundation.org/grants",
    });
  });

  it("fills name from domain when missing", () => {
    const { rows } = parseCsv("url\nhttps://www.gatesfoundation.org/grants\n");
    expect(pickNameUrl(rows[0]!)).toEqual({
      name: "gatesfoundation",
      url: "https://www.gatesfoundation.org/grants",
    });
  });
});

describe("nameFromUrl", () => {
  it("strips www and common TLDs", () => {
    expect(nameFromUrl("https://www.donor.org/path")).toBe("donor");
    expect(nameFromUrl("https://example.com.vn/x")).toBe("example");
    expect(nameFromUrl("https://bbc.co.uk")).toBe("bbc");
    expect(nameFromUrl("https://ec.europa.eu/grants")).toBe("ec.europa");
  });
});
