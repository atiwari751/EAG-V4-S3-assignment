# Still Point Companion

[Still Point Companion](still-point-companion) is a Chrome extension for staying with a task and picking it up again later. Open the pocket watch on a page, write down what you want to do and choose how long to work. If you need something from another page or your inbox, you can ask the watch to find it while you keep reading.

Suppose you're reading a paper and remember that your instructor sent a notebook for the assignment. You can ask, “Find the latest assignment email, read it and give me the notebook link.” The watch slides away. When the badge changes from **…** to **✓**, open it again to see the answer or error. Expand **Agent activity** to see which tools ran, what each one received and what came back.

## How a session works

**Start on the page you want to return to.** Still Point remembers that page even if you add more tabs to your reading desk. Use **Desk → + Current page** to keep another reference. **Ask** can also handle an errand unrelated to your original intention.

**When the timer ends**, the watch compares the active page with your intention. It can say you're on track, the page might be related, you've taken a detour or there isn't enough information to tell. If it can't read the page or verify the reply, you can still choose what to do.

| Action | What happens |
| --- | --- |
| Break | Pause for two minutes. Resume when you're ready. |
| Continue | Start another interval on the current page. |
| Back | Return to the starting page and restart the timer. If you closed it, the watch asks before reopening it. |
| Finish | Write an optional note about where you stopped and a next step. You can also finish early. |

**To pick up where you stopped**, open the Journal and choose **Restore desk & resume**. Still Point reuses matching tabs in the current window, opens missing pages and restores reading positions where possible. Your next save updates the same Journal entry. The Journal survives a Chrome restart. It doesn't preserve unsaved edits or the internal state of a web app.

## How the agent harness works

The [Session 2 extension](https://github.com/atiwari751/EAG-V4-S2-assignment) used Gemini to check whether a page matched an intention. This version also lets Gemini choose a sequence of actions. The **harness** is the part of the extension that gives Gemini tools, checks its choices, runs each tool and keeps track of what happened.

### Tools

The [tool definitions](still-point-companion/schemas.js) describe the arguments and expected result for each of the nine tools. Gemini can choose four by default and two more when Gmail is connected. The last three run only when you act on a session in the watch or Journal.

| Tool | Who can start it | What it does |
| --- | --- | --- |
| `get_session_tabs` | Gemini | Lists the IDs, titles and hostnames of pages saved on this desk. |
| `read_page` | Gemini | Reads up to 6,000 characters from a saved tab and returns its source. The tab must still be open at the saved URL. |
| `get_errand_history` | Gemini | Retrieves up to five recent completed errands from this session, excluding errands that used Gmail. |
| `search_web` | Gemini | Searches public information through Google Search and returns a summary with up to six sources. |
| `search_emails` | Gemini with Gmail connected | Finds up to five matching messages and returns their IDs, headers, snippets and links. |
| `read_email` | Gemini with Gmail connected | Reads a message found during this errand. Returns up to 5,500 characters of plain text or a snippet for HTML-only mail. Attachments are excluded. |
| `save_session` | You | Saves your note, next step, desk and completed errands locally. |
| `load_session` | You | Opens a saved entry for review. |
| `restore_workspace` | You | Reopens the desk and starts a new interval for the same intention. |

### The agentic loop

For the notebook request, a typical run takes three turns. The exact path depends on what the tools find.

1. Gemini asks to run `search_emails`. The extension checks the query, runs the search and returns the matches.
2. Gemini chooses a message ID from those matches and asks to run `read_email`. The extension checks the ID, retrieves the message and validates the result.
3. Gemini returns the notebook link. If the message doesn't contain it, Gemini can request another search or read another match instead.

Each turn includes the original question, the intention, every earlier model response and each tool result or corrective error from this errand. The [agent loop](still-point-companion/core.js) rebuilds the list of available actions on every turn. Once a desk or Gmail tool runs, public search is disabled for the rest of that errand. For a comparison involving public and private information, the public lookup has to happen first.

The [background worker](still-point-companion/worker.js) runs one errand at a time. You can close the watch without cancelling it or reopen it to stop the errand.

### Agent activity and observability

Open **Ask → Agent activity** in the watch to inspect the latest errand, even while it runs. Expand a step to see the tool name, its purpose, the arguments it received and the result or error it returned. If the agent retries, the next attempt appears as a separate step.

Still Point logs these steps locally in your Chrome profile. A new errand replaces the log. Saving or discarding the session clears it. The Journal keeps completed questions, answers and sources.

### Four validation checkpoints

| Check | What Still Point checks | Example |
| --- | --- | --- |
| 1. Response format | The [Gemini request](still-point-companion/providers.js) includes a JSON schema for the actions available on that turn. | A final answer becomes an option only after a tool returns a valid result. |
| 2. Local input check | `parseTurn`, `validate` and `check` verify the whole response, including required fields, types, lengths and patterns. They reject extra fields. | A call to `read_email` needs a string ID and a short purpose. A response cannot request a tool and give a final answer together. |
| 3. Context check | The extension checks whether this particular action is allowed given what happened earlier. | Even a correctly formatted message ID is rejected unless a search found it in this errand. |
| 4. Local result check | `validateResult` checks the returned fields and their consistency with the request before the result goes back to Gemini. | The returned message ID must match the requested ID. |

### What happens during an email lookup

```mermaid
sequenceDiagram
    participant E as Chrome extension
    participant M as Gemini API
    participant G as Gmail API
    Note over E,M: User asks for the assignment notebook
    loop Up to 9 agent turns, including corrections
        E->>E: Build the schema for enabled actions
        E->>M: Instructions, schema and full errand history
        M->>M: 1. Constrain the response to the supplied schema
        M-->>E: One JSON action
        E->>E: 2. Parse and validate the action locally
        alt Invalid action
            E->>E: Record a corrective error
        else Valid final answer
            E->>E: Show the answer and sources, then stop
        else Valid tool request
            E->>E: 3. Check permissions and prior results
            alt ID not found in this errand
                E->>E: Reject the read before contacting Gmail
            else Allowed search or read
                E->>G: Search messages or read a matched ID
                G-->>E: Matching messages or email content
                E->>E: 4. Validate the tool result locally
                alt Valid result
                    E->>E: Save the result and allow a final answer
                else Invalid result or tool error
                    E->>E: Keep only the checked error message
                end
            end
        end
        Note over E: If continuing, update Agent activity and history
    end
```

**Retries share a nine-turn limit.** After a bad action, a tool failure or an invalid result, the extension sends a checked error message on the next turn. Gemini can correct the call or choose another tool. A failure of the main Gemini request stops the errand. The separate [timer check](still-point-companion/focus.js) allows one correction for an invalid assessment.

A valid response can still be wrong. For example, a successful email search allows Gemini to answer from a snippet. The harness doesn't guarantee that it read the full message or verified every claim. The trace and source link let you check.

## Running it locally

Follow the [installation and Gmail setup guide](still-point-companion/README.md). On first setup, copy [manifest.template.json](still-point-companion/manifest.template.json) to `manifest.json` in the same folder. Load the `still-point-companion` folder unpacked in Chrome and supply your own Gemini key. Git ignores both the local manifest and key file. Gmail is optional and read-only. To try the loop without Gmail, save a few pages and ask, “Which page on my desk best explains self-attention? Read it and show me the relevant passage.”

**What leaves the browser.** The timer check sends Gemini the intention, page title, hostname and up to 4,000 characters of visible text from a supported page. It skips Gmail, forms and editable fields. Optional mid-session nudges use titles on selected sites. An errand sends its question and tool results to Gemini, which can include private page text or email. Chrome stores the Journal and recent activity locally without application-level encryption. Keep the extension folder private because it contains your local key.

## What the tests checked

On **20 December 2026**, all **16 automated tests passed**. The [agent tests](still-point-companion/tests/agent.test.mjs) and [focus tests](still-point-companion/tests/focus.test.mjs) run from the repository root with Node.js 24.

```sh
node --test still-point-companion/tests/*.mjs
```

| Test group | Result | What the run showed |
| --- | ---: | --- |
| Tool inputs, outputs and response shapes | 4/4 | All nine tools accepted the sample inputs and results. The checks rejected extra fields, missing purposes, mixed actions and mismatched IDs. |
| History, retries, cancellation and limits | 3/3 | Earlier interactions survived corrections. Invalid results stayed out of history. Cancellation stopped execution and repeated invalid calls stopped at nine turns. |
| Gmail, search and provider requests | 4/4 | The request included a schema. Search required sources. Reading private data closed public search. Gmail reads required a prior match and skipped attachments. |
| Timer, break and starting page | 2/2 | A two-minute break preserved the intention. Changing the desk didn't change the return target. |
| Attention checks | 3/3 | The check limited page text, omitted URL paths and queries, excluded Gmail and rejected invented evidence. |
| Separate Chrome walkthrough | Passed | The watch opened and retracted, a desk errand returned one page, a Chrome alarm fired, and saving after restore updated the same entry. |

The Chrome walkthrough used a temporary profile, a local sample page, shortened deadlines and simulated Gemini replies. The automated tests also used sample data. These results cover the extension's behavior. They don't measure live Gemini accuracy, latency, cost or access to a real inbox.
