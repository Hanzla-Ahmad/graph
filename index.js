import jsonfile from "jsonfile";
import moment from "moment";
import simpleGit from "simple-git";
import random from "random";

const path = "./data.json";
const git = simpleGit();

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------

// The message to draw. Only letters present in FONT (below) are supported.
// Use a single space between words.
const MESSAGE = "HIRE ME!";

// How many commits to make on an "on" pixel. GitHub roughly buckets shade
// by commit count, so higher = darker green. 4-6 gives a solid dark green
// without being excessive.
const COMMITS_PER_PIXEL = 5;

// Whether to also scatter light random commits across the *rest* of the
// year (after the message) so the graph doesn't look empty everywhere else.
// Set to false if you only want the message itself.
const FILL_REST_OF_YEAR = true;
const RANDOM_FILL_COMMITS = 60;

// ---------------------------------------------------------------------------
// 5x7 PIXEL FONT
// Each letter is 7 rows (top -> bottom, matching GitHub's Sun -> Sat rows)
// by 5 columns. '1' = commit that day, '0' = leave blank.
// ---------------------------------------------------------------------------

const FONT = {
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
  " ": ["000", "000", "000", "000", "000", "000", "000"], // 3-col-wide blank
  "!": ["1", "1", "1", "1", "0", "0", "1"], // 1-col-wide bar + dot
};

const LETTER_GAP = 1; // blank columns between letters

// ---------------------------------------------------------------------------
// Build the list of {x, y} pixels ("x" = week column, "y" = day row 0-6)
// that should receive commits, by laying the message out left to right
// starting at the very first week of the graph (x = 0).
// ---------------------------------------------------------------------------

function buildPixels(message) {
  const pixels = [];
  let xOffset = 0;

  for (const char of message.toUpperCase()) {
    const glyph = FONT[char];
    if (!glyph) {
      console.warn(`Skipping unsupported character: "${char}"`);
      continue;
    }

    const width = glyph[0].length;
    for (let y = 0; y < glyph.length; y++) {
      for (let x = 0; x < width; x++) {
        if (glyph[y][x] === "1") {
          pixels.push({ x: xOffset + x, y });
        }
      }
    }

    xOffset += width + LETTER_GAP;
  }

  return { pixels, totalWidth: xOffset };
}

// ---------------------------------------------------------------------------
// Commit helpers
// ---------------------------------------------------------------------------

// GitHub's contribution graph always starts each column on a Sunday.
// The naive "1 year ago" anchor date is almost never itself a Sunday, so we
// snap it back to the most recent Sunday first. Without this, row 0 doesn't
// actually line up with GitHub's Sunday row for every column, and the whole
// grid renders skewed/diagonal instead of as clean vertical letters.
function getAnchorSunday() {
  const oneYearAgo = moment().subtract(1, "y").add(1, "d");
  const dayOfWeek = oneYearAgo.day(); // 0 = Sunday ... 6 = Saturday
  return oneYearAgo.subtract(dayOfWeek, "d");
}

const ANCHOR = getAnchorSunday();

function dateFor(x, y) {
  // x = 0 is the first Sunday-aligned week at (or just before) the start
  // of the graph; y = 0..6 is Sun..Sat within that week.
  return ANCHOR.clone().add(x, "w").add(y, "d");
}

async function commitOnDate(date, seed) {
  const iso = date.format();
  const data = { date: iso, seed }; // "seed" keeps each commit's content unique
  await jsonfile.writeFile(path, data);
  await git.add([path]);
  await git.commit(iso, { "--date": iso });
}

async function drawMessage() {
  const { pixels, totalWidth } = buildPixels(MESSAGE);
  console.log(
    `Drawing "${MESSAGE}" across ${totalWidth} columns (${pixels.length} lit days, ${
      pixels.length * COMMITS_PER_PIXEL
    } commits)...`
  );

  let count = 0;
  for (const { x, y } of pixels) {
    const date = dateFor(x, y);
    for (let i = 0; i < COMMITS_PER_PIXEL; i++) {
      await commitOnDate(date, i);
      count++;
    }
  }
  console.log(`Message done: ${count} commits.`);
  return totalWidth;
}

async function fillRestOfYear(startWeek) {
  console.log(`Scattering ${RANDOM_FILL_COMMITS} random commits after week ${startWeek}...`);
  for (let i = 0; i < RANDOM_FILL_COMMITS; i++) {
    const x = random.int(startWeek, 53);
    const y = random.int(0, 6);
    await commitOnDate(dateFor(x, y), `fill-${i}`);
  }
  console.log("Random fill done.");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

(async () => {
  const usedWidth = await drawMessage();

  if (FILL_REST_OF_YEAR) {
    await fillRestOfYear(usedWidth);
  }

  console.log("Pushing to remote...");
  await git.push();
  console.log("Done! Give GitHub a few minutes to refresh your contribution graph.");
})().catch((err) => {
  console.error("Something went wrong:", err);
  process.exit(1);
});
