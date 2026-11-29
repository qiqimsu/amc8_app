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
Problem types are read from the selected sets. Type filters start selected and
can be adjusted before starting a test.
The set selector also provides Select all and Clear all actions; unavailable
sets remain disabled.