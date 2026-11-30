/amc8_app
  ├── index.html
  ├── style.css
  ├── script.js
  ├── manifest.json
  ├── sw.js
  ├── readme.txt
  ├── LICENSE
  └── data
      ├── index.json
      └── sets
          ├── set_<year>.json (AMC 8: 1985-2026, excluding 2021)
          ├── set_1985.json
          ├── set_mix_50.json
          ├── set_algebra.json
          ├── set_geometry.json
          └── set_counting.json

Year entries are listed in data/index.json. Keep a year unavailable until its
set_<year>.json file has been added, then set "available" to true. The app
rejects a selected set if any problem has no options or an invalid answer index.
Problem entries may include optional "hint" and "big_hint" strings alongside
"explanation". The quiz disables the corresponding button when a field is empty
or absent.
Problem entries may include an optional "image" string containing an
app-relative image path (for example, "data/images/set_2023_images/amc8_2023_problem_2.png")
and an optional "image_alt" description. A leading slash is also accepted and
resolved from the app root. The image is shown in quiz, answer review, and saved
test review; include the file in the app for offline use.
An option may remain a string or be an object with optional "text", "image",
and "image_alt" fields. For example:
{"text":"A","image":"data/images/set_2023_images/amc8_2023_problem_2_option_a.svg","image_alt":"Option A diagram"}
The answer remains the zero-based index into the options array.
Problem types are read from the selected sets. Type filters start selected and
can be adjusted before starting a test.
Problem-level filters group problems by ID: 1-10, 11-20, 21-25, and Other.
Each problem allows two answer attempts. A first incorrect attempt does not
reveal the correct answer; it is shown after a second incorrect attempt.
The quiz includes a four-operation calculator beside each problem. It can be
shown or hidden with the quiz header control; its display is cleared when
moving to the next problem.
The set selector groups AMC 8 years into 1985-1994, 1995-2004, 2005-2014,
and 2015-2026 sections, with practice sets in their own section. Select a
group to include all available sets in it, or expand it to choose individual
sets. Global Select all and Clear all actions are also available; unavailable
sets remain disabled.
Each available problem set has a Review button that opens all its problems with
correct answers, explanations, and associated images.

The app opens in a guest account by default. Guest progress and test history
are saved in the current browser on this device. Existing local accounts can
still be used from Switch account.
For offline practice, open the app online once using HTTPS or localhost. The
service worker downloads the app and every available problem set, then serves
them from cache when the network is unavailable.