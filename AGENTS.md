# SciQuiz repository instructions

SciQuiz runs on GitHub Pages at [https://lcarey.github.io/offline_quiz/](https://lcarey.github.io/offline_quiz/). Use this URL in learner-facing installation instructions. Use `python3 serve.py` and localhost for development.

Keep app and content URLs relative to the `/offline_quiz/` project path. When changing the offline app, update the service worker cache version and include any new runtime assets in its precache.

For each app or content release, update `release.json` with the matching software version and a UTC release timestamp. Keep its version aligned with `CACHE_NAME` in `sw.js` so the home screen dates and online update checks stay accurate.

After editing registered question banks, run `python3 tools/quiz_creator.py refresh-catalog` and `python3 tools/quiz_creator.py validate-all`. Preserve stable book and question IDs so learners can resume sessions and review missed questions.
