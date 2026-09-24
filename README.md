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

The security sections (`security`, `known`) also need Docker. The other
sections run without it.

## Usage

Every project keeps its own `site-audit.json` in its own folder. The command
reads the file in the folder it is run from.

```
site-audit example > site-audit.json    write an example config file
site-audit                              run every section in order
site-audit careless accessibility       run only the sections named
site-audit monkey                       the section that touches data, only runs by name
site-audit --compare                    what closed and what is new since the last run
site-audit --headed                     open the browser where you can see it
site-audit record <address>             record your own clicks as a test
site-audit --help                       short help
```

The report is written as markdown and json into the `audit-report/` folder next
to `site-audit.json`. The markdown is for reading, the json is for handing to
another tool.

## Sections and the order they run in

The order is fixed. Whatever order you write them in, the tool runs them in its
own.

| # | Section | What it does | Touches data |
|---|---|---|---|
| 1 | `accessibility` | axe-core rules (wcag2a, wcag2aa, best-practice) | no |
| 2 | `accessibility2` | second opinion from pa11y (HTML CodeSniffer) | no |
| 3 | `speed` | Lighthouse: speed and best practices scores | no |
| 4 | `visual` | comparison with the last run's screenshot | no |
| 5 | `careless` | types twelve bad values into every box | no, never submits a form |
| 6 | `monkey` | clicks, types and scrolls at random with gremlins.js | **yes** |
| 7 | `security` | passive security scan with OWASP ZAP | no |
| 8 | `known` | known hole templates with Nuclei | no |

The reason for the order is not tidiness. `monkey` changes the data the site
holds, so every section that reads the site as the office left it has to have
finished before it. The two security scans come last because they take minutes,
not seconds.

`monkey` does not run on its own. It has to be asked for by name
(`site-audit monkey`), because what a monkey did to real data can only be found
out by going back to a backup.

The `careless` section never submits a form. It types the values into the box,
looks at whether the screen objects, and puts the old value back. What gets
written on save is the job of the project's own tests; they know what should
have been written.

If a screen does not open at all, the tool skips it in the remaining sections
and says at the end how many did not open. Any other finding about a screen
that will not open would be a guess anyway.

## How to use it

Do not fix section by section. One run, one report, then sort:

1. Run everything with `site-audit` and get one report.
2. Split the findings in three: fix now (data loss, data leak, wrong number,
   permissions), write down as open work, never do.
3. Fix only the first bucket.
4. Run again with `site-audit --compare`. The report says what closed and what
   is new since the last run.

The reason: axe, pa11y and `careless` each report the same box separately. Fix
tool by tool and you fix the same thing three times. What matters is also only
clear once the whole of it can be seen.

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

## Looked at and found right

Not every finding is a fault. A password box can take any character, a twelve
digit telephone number is valid, and some of the zeros in the boxes are written
by the panel itself. Rather than quietly dropping these from the report, they
are written into `site-audit.json` with the reason:

```json
"accepted": [
  { "attempt": "database injection", "reason": "A free text box has to accept quotes, and the save path already cleans them." },
  { "field": "s_phone", "attempt": "twelve digit number", "reason": "A twelve digit telephone number is valid." }
]
```

Every key given has to match. With only `attempt`, that value is accepted in
every box; with `field` as well, only in that box. `type`, `screen`, `field`,
`attempt` and `rule` can be used for matching.

`reason` is required. A line without a reason stops the tool from starting at
all, because an acceptance with no reason soon becomes a silence nobody
remembers agreeing to.

A line that does not say what it accepts is refused too. A line carrying only
`reason` matches every finding and empties the report completely. For the same
reason an unknown key (such as `screeen`) is an error: a typo means a line that
is not limited by anything.

Accepted findings are listed at the top of the report with their count and
reason. Anybody who disagrees with a reason deletes that line and the finding
comes back.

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
  "sections": ["accessibility", "accessibility2", "speed", "visual", "careless", "security", "known"],
  "speedMax": 3,
  "monkeyDuration": 8000,
  "report": "audit-report"
}
```

If `screens` is left empty, the tool follows the links from the start address
as far as `depth` and walks the screens it finds.

`publicAddress` is only needed for the security sections (`security`, `known`).
They look at the site from outside and run inside Docker. A site served on
`localhost` writes `localhost` into its own pages, and when the browser in the
container follows those links it knocks on its own door. If the site is also
reachable through a tunnel or a domain name, that address goes here:

```json
"address": "http://localhost:8082/wp-admin/admin.php?page=dashboard",
"publicAddress": "https://site.example/"
```

## Tools used

Playwright (browser and click recording), axe-core and pa11y (accessibility),
Lighthouse (speed and scores), pixelmatch (visual difference), gremlins.js
(random clicking), OWASP ZAP and Nuclei (security). Each comes with its own
licence.

The visual comparison is done inside the tool with pixelmatch rather than with
BackstopJS. BackstopJS brings its own config file and its own browser, so it
would do the same walk a second time; here the comparison uses a picture of the
page that is already open.
