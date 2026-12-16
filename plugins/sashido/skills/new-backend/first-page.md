# The first page: the backend, working, in the person's browser

A backend nobody can see is hard to be glad about. When the person asked for a page that shows it working, or the app is brand new and has no frontend yet, put the page in `first-page-file.md` (next to this file) online as the app's front page. It is a finished page: you fill in the block at its top and change nothing below it. It needs no build, no framework and no SDK.

What the person gets: the app's name, a count of every class shown, the real rows as cards, a board or a list, and a "Live" light. A row that is added or changed shows up by itself within a few seconds and glows for a moment. A class that visitors may not read is shown as a locked box, which is the proof that private data is private.

## 1. Decide what a visitor may see

The page is opened by anyone, signed in or not, so it reads the data as a visitor does.

- Show a class only when the plan said **everyone may see it** (a menu, a catalog, public posts). Give exactly that with `update_class_permissions`: `find`, `get` and `count` for everyone (`"*"`), and leave creating, changing and deleting as they are. Never `access: "public"` for this: it would let anyone write too.
- Never open a class to make the page prettier. Private data (orders of real people, payments, messages) goes on the page as a `locked` block. On a brand new app with made-up rows the person may still say "show the orders too": ask, and say that it makes them readable by anyone until it is closed again.
- Read it back with `get_class_permissions` before you go on.

## 2. Fill in the top of the file

```js
const PAGE = {
  appId: '<applicationId from get_app>',
  jsKey: '<the JavaScript key from get_app>',
  api: '/1',                    // leave as it is when the app serves the page
  name: 'Town Bites',           // the app's name, as the person says it
  tagline: 'Food from the places you love, followed to your door.',
  accent: '#ff7a3d',            // one colour that suits the app
  blocks: [
    { kind: 'cards', className: 'Restaurant', title: 'Restaurants',
      titleField: 'name', textField: 'cuisine', badgeField: 'isOpen',
      imageField: 'photo', metaFields: ['etaMinutes'] },
    { kind: 'board', className: 'Order', title: 'Orders, live',
      statusField: 'status', steps: ['placed', 'cooking', 'on the way', 'delivered'],
      titleField: 'customerName', textField: 'items', metaFields: ['total'] },
    { kind: 'list', className: 'Courier', title: 'Couriers',
      titleField: 'name', textField: 'currentZone', badgeField: 'isOnline' },
    { kind: 'locked', className: 'Payment', title: 'Payments',
      note: 'Only the server reads these.' }
  ]
};
```

| Kind | Shows | Use it for |
|---|---|---|
| `cards` | a tile per row, with a picture or a coloured initial | the things the app is about: places, products, posts |
| `board` | a column per value of `statusField`, in the order of `steps` | anything that moves through steps: orders, tickets, bookings |
| `list` | a line per row | people, devices, anything short |
| `locked` | a box that says the class is private; nothing is read | what a visitor must not see |

- `titleField` is a text field that names the row. `textField` is one more line under it. `metaFields` are small labels (numbers, short texts, dates). `badgeField` is a boolean (`isOpen` shows "open" or "not open"). `imageField` is a File field or a text field with an `https` address.
- Pointers, relations and objects are not shown; pick text, number, boolean and date fields.
- Three or four blocks are enough. Put the one that moves (the `board`) second, where it is seen without scrolling far.
- A block whose class turns out to be closed shows as locked by itself.
- Only the app ID and the JavaScript key go into the file. They are public values. Nothing else from `get_app`, never the master key.

## 3. Put it online and look at it

1. Write the page (what is between the fences of `first-page-file.md`, with your `PAGE` block) as `public/index.html` with `write_code_file`, then `apply_code` (see `server-code`). Files under `public/` alone restart nothing. If the app already has a front page, do not replace it: use `public/live/index.html` and say so.
2. Open the page's address yourself and check it: the name, the counts, real rows in every block that is not locked. A block that says "This could not be read right now" means a wrong class name or key; "Private" on a class that should show means its permissions are still closed.
3. Keep the draft only when the person says so, as for any code.

## 4. Make it move, in front of them

This is the moment the person remembers. Give them the address and ask them to open it. Then, while they look:

> Watch the Orders board. I am moving Mira's order to "cooking" now.

Change that row with `update_object`, add one with `create_object`, and say what they should have seen. Tell them they can do the same from the SashiDo Dashboard, under Database.

Then say what is true: which classes anyone can read because of this page, that the page asks for the rows every few seconds while it is open and visible (those are ordinary API requests of the app), and how to close a class again.

## What is not tried

The page was checked in a browser with made-up rows, on a laptop and on a phone. It reads through the app's REST API with the JavaScript key. If a read is refused although the class is open to everyone, say so to the person instead of opening more.
