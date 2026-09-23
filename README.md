# site-audit

One command that walks a site from end to end the way the people who will use
it do. The careless user, the malicious user and the screen reader, on the same
walk.

It is not meant to replace a full test suite. It is meant to ask the same
questions on every screen before going live, and to write down **the places
where the screen said nothing**: if somebody types nonsense into a box and is
told nothing, that is not a crash, so no test catches it. The office finds out
a week later, in the record of a student called 2332.

## Installation

```
git clone <this repo> ~/site-audit
cd ~/site-audit
npm install
npx playwright install chromium
npm link          # makes the "site-audit" command work in any folder
```

The security scan (the `security` section) also needs Docker. The other
sections run without it.

## Usage

Every project keeps its own `site-audit.json` in its own folder. The command
reads the file in the folder it is run from.

```
site-audit example > site-audit.json    write an example config file
site-audit                              run every section
site-audit careless accessibility       run only the sections named
site-audit --headed                     open the browser where you can see it
site-audit --help                       short help
```

The report is written as markdown and json into the `audit-report/` folder next
to `site-audit.json`. The markdown is for reading, the json is for handing to
another tool.

## Sections

| Section | What it does | What it looks for |
|---|---|---|
| `careless` | Types twelve values into every box: single letter, digits only, negative number, zero, twelve digit number, 300 characters, spaces, script tag, tag with an event handler, database injection, emoji, line break | Whether the screen said anything |
| `monkey` | Clicks, types and scrolls at random with gremlins.js | Script errors, requests that return 500, dialogs that will not close |
| `accessibility` | Applies the axe-core rules (wcag2a, wcag2aa, best-practice) | Accessibility, and boxes with no name |
| `security` | Passive security scan with OWASP ZAP (Docker) | Missing headers, exposed information |

The `careless` section never submits a form. It types the values into the box,
looks at whether the screen objects, and puts the old value back. What gets
written on save is the job of the project's own tests; they know what should
have been written.

## Not touching data

Two protections are there so the tool can be run against real data.

- Addresses in the `neverOpen` list are never opened.
- Buttons carrying a word from the `neverPress` list (delete, remove,
  logout...) are taken off the page before the monkey is let loose. A monkey
  cannot be told "do not press that", so the button is removed instead.

Even so, the right thing is to do the first run on a copy.

## Password

No password is written into `site-audit.json`. A value written as `${NAME}` is
read from the environment:

```json
"login": { "username": "admin", "password": "${AUDIT_PASSWORD}" }
```

```
AUDIT_PASSWORD='...' site-audit
```

If the variable is not set the tool does not run, and says so plainly. It is
still a good idea to put `site-audit.json` in the project's `.gitignore`.

## Example config file

```json
{
  "address": "http://localhost:8080/panel",
  "login": {
    "address": "http://localhost:8080/login",
    "username": "admin",
    "password": "${AUDIT_PASSWORD}",
    "usernameField": "#user_login",
    "passwordField": "#user_pass",
    "button": "#wp-submit",
    "marker": "#adminmenu"
  },
  "screens": ["/panel/students", "/panel/add-student"],
  "depth": 1,
  "neverOpen": ["logout", "action=delete"],
  "sections": ["careless", "monkey", "accessibility", "security"],
  "monkeyDuration": 8000,
  "report": "audit-report"
}
```

If `screens` is left empty, the tool follows the links from the start address
as far as `depth` and walks the screens it finds.

## Tools used

Playwright (browser), axe-core (accessibility), gremlins.js (random clicking),
OWASP ZAP (security). Each comes with its own licence.
