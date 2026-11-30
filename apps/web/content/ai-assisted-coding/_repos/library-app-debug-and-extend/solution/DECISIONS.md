# Decisions: LIB-204, book table search

Filled in during Part 1 (8 minutes), before any code. **Asked** means I would confirm it with the product
manager; **assumed** means I chose and say so in the pull request.

## The search box

- Fields it searches: title and author. The request says "title (or the author, if that is easy)". Not genre,
  format, year or branch; ISBN is out of scope. **Asked.**
- Case and accents: ignored on both sides, using the existing `textutil.fold` that the table already sorts by.
  The data has Inés Calderón and Zoë Achterberg; a librarian types "calderon". **Asked.**
- More than one word: split on spaces; every word must appear in the title or the author, any order, either
  field. "calderon saffron" should find her book. A word may be part of a longer word ("harb"). **Asked.**
- Blank text, very long text: blank or only spaces means no search. Over 100 characters after trimming is a 400
  naming `q`. **Assumed** (100 is my number).

## The two dropdowns

- Which field each one filters, and the values it sends: `genre` and `format`, sending the codes already in
  `config.GENRES` and `config.FORMATS`. The request's words ("crime", "kids", "print", "audio") are labels, not
  codes; labels are undecided, so the API must not depend on them. **Asked.**
- "All", or nothing picked: blank or missing means any, the same convention as the existing branch picker.
  **Assumed**, from `web.branch_param`.
- Together with each other, with the search and with the branch picker: AND. **Asked.**

## Pages and counts

- What `total` means with a filter on: matching titles across all pages. **Asked.**
- Where the filtering happens, and what happens to the page number: on the server, after the visibility and
  branch scope and before pagination; production has about 40,000 titles. The API keeps no state; the front end
  goes back to page 1 when a filter changes. A page past the end stays an empty page. **Assumed.**
- Order of the rows: unchanged (folded title, then id). No relevance ranking. **Asked.**

## Bad input

- Unknown dropdown value, bad search text: 400 with the existing `invalid_param` error body, naming the param.
  **Assumed**, from `web.bad_param`.

## Other questions I would ask

- Should the numbers above the table follow the filters? (I expect yes. Today they are computed before the
  branch filter, so they already disagree with the rows: that is a bug or a decision, and I need to know which.)
- Must a search ever reveal titles held only in the Reserve Vault? (I assume never, as today.)
- How fast is "fast"? I assume one request per keystroke after a short debounce on the front end; the server
  filters about 40,000 titles in memory per request.

## Not doing in this change

- Saved searches, sorting by column, ISBN search (the request rules them out).
- Labels for the dropdown options (marketing owns them; the front end maps codes to labels).
- A search index; filtering in memory is fast enough at today's size, and I will measure before adding one.
