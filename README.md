# ThinkPilot AI Task Agent

An AI task agent demo that takes a goal, breaks it into steps and works through them in the browser, showing the plan first and then executing step by step with real results.

Live demo: https://thinkpilot.netlify.app

## Features

- Goal input with an automatic step by step plan
- Built in tools: summariser, keyword extractor, text cleaner and more
- Live execution feed showing each step as it runs
- Stopword filtering and keyword frequency analysis in plain JavaScript

## Tech stack

- HTML5
- CSS3
- Vanilla JavaScript (tokenisation and text analysis)

## Project structure

```text
ThinkPilot-AI-Task-Agent/
  .gitignore
  index.html
  assets/
    images/
      flatlay.jpg
      hero.jpg
      logo.png
  css/
    style.css
  js/
    script.js
```

## Run locally

No build step needed. Clone the repo and open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

Then open the local address it prints.
