import { test } from "node:test";
import assert from "node:assert/strict";
import { isFinalPrediction } from "../src/utils/finalPrediction.js";

test("matches STOCK MARKET CLOSE regardless of case and punctuation", () => {
  assert.equal(isFinalPrediction("STOCK MARKET CLOSE", ["Red", "Black", "Green"]), true);
  assert.equal(isFinalPrediction("Stock market close?", ["red?", "BLACK!", "green"]), true);
  assert.equal(isFinalPrediction("🔔 stock-market close!!", ["Red", "Black", "Green"]), true);
});

test("rejects other predictions", () => {
  assert.equal(isFinalPrediction("Red or black?", ["Red", "Black", "Green"]), false);
  assert.equal(isFinalPrediction("STOCK MARKET CLOSE", ["1st 12", "2nd 12", "3rd 12"]), false);
  assert.equal(isFinalPrediction("STOCK MARKET CLOSE", ["Red", "Black"]), false);
});
