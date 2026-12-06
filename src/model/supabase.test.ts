import { describe, expect, it, vi } from "vitest";
import { supabaseConfig } from "./supabase";

describe("supabaseConfig", () => {
  it("URL と公開用のキーがそろえば使う(末尾の /rest/v1/ は外す)", () => {
    expect(
      supabaseConfig({
        VITE_SUPABASE_URL: "https://abc.supabase.co/rest/v1/",
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      }),
    ).toEqual({ url: "https://abc.supabase.co", key: "sb_publishable_x" });
  });

  it("どちらかが空なら保存先なし", () => {
    expect(supabaseConfig({ VITE_SUPABASE_URL: "https://abc.supabase.co" })).toBeNull();
    expect(supabaseConfig({})).toBeNull();
  });

  it("秘密のキーが入っていたら使わない(地図は止めない)", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      supabaseConfig({ VITE_SUPABASE_URL: "https://abc.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" }),
    ).toBeNull();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
