import { birthHash, chartToHashInput, parseBirthHash } from "../public/js/plate.js";
import { castChart } from "../public/js/cast.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const chart = {
  meta: {
    subject: "Ada",
    timeUnknown: false,
    houseSystemId: "porphyry",
    birth: {
      date: "1990-01-01",
      time: "00:00",
      lat: 40.7128,
      lon: -74.006,
      timezone: "America/New_York",
      place: "New York",
    },
  },
};

const input = chartToHashInput(chart);
assert(input.hour === 0, `midnight hour became ${input.hour}`);
assert(input.minute === 0, `midnight minute became ${input.minute}`);
const parsed = parseBirthHash(birthHash(input));
assert(parsed.hour === 0 && parsed.minute === 0, `hash round trip ${parsed.hour}:${parsed.minute}`);

let rejected = false;
try {
  castChart({
    name: "A",
    year: 2021,
    month: 2,
    day: 31,
    hour: 12,
    minute: 0,
    timeZone: "UTC",
    lat: 40,
    lon: -74,
    place: "X",
  });
} catch (err) {
  rejected = /does not exist/.test(err.message);
}
assert(rejected, "31 February must be rejected");

const leap = castChart({
  name: "A",
  year: 2020,
  month: 2,
  day: 29,
  hour: 0,
  minute: 0,
  timeZone: "UTC",
  lat: 51.5,
  lon: -0.12,
  place: "London",
});
assert(leap.meta.utc === "2020-02-29T00:00:00.000Z", leap.meta.utc);
assert(leap.meta.birth.time === "00:00", leap.meta.birth.time);

let badLat = false;
try {
  castChart({
    name: "A",
    year: 2000,
    month: 1,
    day: 1,
    hour: 12,
    minute: 0,
    timeZone: "UTC",
    lat: 120,
    lon: 0,
    place: "X",
  });
} catch (err) {
  badLat = /Latitude/.test(err.message);
}
assert(badLat, "latitude out of range must be rejected");

console.log("ok");
