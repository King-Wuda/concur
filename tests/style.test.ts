import assert from "node:assert/strict";
import { test } from "node:test";

import {
  fallbackTitle,
  matchesStyleSearch,
  normaliseUrl,
  oembedEndpoint,
  providerOf,
  sourceLabel,
} from "@/lib/style";

test("pasted links are tidied, and anything that is not a web address refused", () => {
  assert.equal(normaliseUrl("  youtube.com/watch?v=abc "), "https://youtube.com/watch?v=abc");
  assert.equal(normaliseUrl("https://www.tiktok.com/@a/video/1"), "https://www.tiktok.com/@a/video/1");
  assert.equal(normaliseUrl("javascript:alert(1)"), null);
  assert.equal(normaliseUrl("ftp://files.example.com/x"), null);
  assert.equal(normaliseUrl("not a link"), null);
  assert.equal(normaliseUrl(""), null);
});

test("the site a link is from", () => {
  assert.equal(providerOf("https://youtu.be/abc"), "youtube");
  assert.equal(providerOf("https://m.youtube.com/watch?v=abc"), "youtube");
  assert.equal(providerOf("https://vm.tiktok.com/xyz/"), "tiktok");
  assert.equal(providerOf("https://www.instagram.com/reel/abc/"), "instagram");
  assert.equal(providerOf("https://pin.it/abc"), "pinterest");
  assert.equal(providerOf("https://www.gq.com/story/x"), "other");
  assert.equal(sourceLabel("https://www.gq.com/story/x"), "gq.com");
  assert.equal(sourceLabel("https://youtu.be/abc"), "YouTube");
});

test("only YouTube, TikTok and Vimeo are asked for a title, at their own address", () => {
  assert.equal(
    oembedEndpoint("https://youtu.be/abc"),
    "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fyoutu.be%2Fabc",
  );
  assert.ok(oembedEndpoint("https://www.tiktok.com/@a/video/1")!.startsWith("https://www.tiktok.com/oembed?"));
  assert.ok(oembedEndpoint("https://vimeo.com/1")!.startsWith("https://vimeo.com/api/oembed.json?"));
  assert.equal(oembedEndpoint("https://www.instagram.com/reel/abc/"), null);
  assert.equal(oembedEndpoint("http://192.168.0.1/admin"), null);
});

test("a link with no title still reads sensibly", () => {
  assert.equal(fallbackTitle("https://www.instagram.com/reel/abc/"), "Instagram post");
  assert.equal(fallbackTitle("https://youtu.be/abc"), "YouTube video");
  assert.equal(fallbackTitle("https://www.gq.com/story/x"), "gq.com");
});

test("search looks through the title, channel, note and site", () => {
  const link = {
    title: "How to get a low taper fade",
    author: "Barber Joe",
    note: "Ask for a 2 on the sides",
    url: "https://youtu.be/abc",
  };
  assert.equal(matchesStyleSearch(link, "taper youtube"), true);
  assert.equal(matchesStyleSearch(link, "joe sides"), true);
  assert.equal(matchesStyleSearch(link, "cologne"), false);
});
