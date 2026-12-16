# The first screen: this person's product, designed for it alone

A backend nobody can see is hard to be glad about. When the person asked for a page they can open, or the app is new and has nothing to look at yet, you make the first screen of **their** product, on their real data, and put it online in the app.

There is no template here, on purpose. Two people with two ideas must get two pages that have nothing in common but that they work. A page that could belong to any product is a failure, however tidy. The measure is one question: would a person who knows this kind of business think a professional designer made it for this business?

## 1. Know the product before you draw

From what the person said and what the app stores, write down for yourself:

- what the product is, in one sentence, and who uses it (a hungry person at home, a gym owner at a desk, a child);
- the one thing that user came to do on the first screen;
- how it should feel to that user (appetising, calm, fast, playful, trustworthy), in two or three words;
- what is alive in it: the thing that changes while someone watches (an order on its way, a seat taken, a score).

If the person has a brand already (a site, a logo, colours in the project), that brand leads and the rest of this file serves it.

## 2. Look at real design for this kind of product

Do this before any code. Designers do not start from nothing, and you should not start from your own habits.

1. Search the places designers show finished work, for this category of product, and open the results: Awwwards, Dribbble, Behance, Mobbin, Land-book, Godly, Lapa, SiteInspire, and the real sites of the best known products in the category. Search by the category in the person's words ("food delivery", "climbing gym booking", "habit tracker for kids"), not by "dashboard" or "landing page".
2. Pick three to five references that suit this product and this user. Look at them properly: the layout and its rhythm, the typefaces and their sizes, the colours and how few there are, the photographs or illustrations, how one thing is made the most important, the words on the buttons.
3. Write the design direction, short and specific to this product:
   - **Type**: the display face and the text face, and why they suit it;
   - **Colour**: the background, the ink, one accent, and where the accent is allowed;
   - **Layout**: what the eye meets first, second and third;
   - **Pictures**: photographs, illustration, icons or none, and their character;
   - **Voice**: how this product speaks, with the real headline and the real button words;
   - **Motion**: what moves, and only what means something.
4. Tell the person the direction in three or four lines and name the references you took it from, before you build. They may say "warmer" or "more serious" now, which is cheaper than after.

References are for learning what good looks like in this category. Never copy a reference's layout whole, its text, its pictures, its logo or its name. If you cannot open the web, say so, ask the person for one or two products whose look they like, and work from those and from their own words.

## 3. Build it as the product, not as a view of the data

- The page is the product's own first screen: its name, its headline in its voice, its main action. Never a list of classes, counts of rows, or field names as labels. A person sees "25 min", not "etaMinutes: 25".
- Use the real rows. Order them and choose what to show as the product would: the open places first, the next booking on top.
- One thing on the page is alive: it changes when the data changes (ask again every few seconds while the page is visible, or a Live Query when the class has them on), and the change is seen, not just applied.
- Write the words. Headline, empty states, buttons and small labels are part of the design; no placeholder text, no "Lorem", no "Welcome to my app".
- Pictures: the files the rows hold when they have them. Otherwise drawn or typographic solutions that suit the direction, made by you in the page. No stock photo addresses you have not opened, no emoji standing in for icons.
- It works on a phone and on a laptop, loads quickly, and is readable by someone with poor sight (contrast, sizes, focus).
- One file, no build, when that is enough: `public/index.html` (see `frontend` and `server-code` for anything larger). Fonts from a font service are fine; a framework from a random address is not.

Habits to notice in yourself and refuse, because they are what makes a page look generated: the same safe typeface for everything, a purple or blue gradient on dark, glass cards, a grid of identical rounded cards with an initial in a coloured square, a row of statistic tiles, emoji as decoration, everything centred, shadows and glow everywhere. If your page has these and the references do not, start the layout again from the references.

## 4. Only what a visitor may see

The page is opened by anyone, signed in or not, so it reads the data as a visitor does.

- Show a class only when the plan said **everyone may see it** (a menu, a catalog, public posts). Give exactly that with `update_class_permissions`: `find`, `get` and `count` for everyone (`"*"`), and leave creating, changing and deleting as they are. Never `access: "public"` for this: it would let anyone write too.
- Never open a class to make the page prettier. What belongs to one person (their orders, their messages) is shown after they sign in, or with made-up rows only when the person agreed that these are readable by anyone until closed again. Say which.
- The page holds the app ID and the JavaScript key from `get_app`, and nothing else. Every value from a row is put on the page as text, never as markup.
- Read the permissions back with `get_class_permissions` before you go on.

## 5. Look at your own work, as a designer would

1. Put it online: `write_code_file` for `public/index.html`, then `apply_code` (see `server-code`). If the app already has a front page, do not replace it; use a folder (`public/live/index.html`) and say so.
2. Open it and look at it, at a laptop width and at a phone width; take a picture if you can. Put it beside your references and ask: is it at their level? Is the most important thing the most visible? Would this page be wrong for any other product? Fix what is not, at least once. The first version is a draft.
3. Check that it tells the truth: real rows, the right counts, nothing private.

## 6. Make it move, in front of them

Give the person the address and ask them to open it. Then, while they look, change something real and say what to watch:

> Watch Mira's order. I am marking it as on its way now.

`update_object` or `create_object`, then say what they should have seen, and that they can do the same from the SashiDo Dashboard under Database.

Then say what is true: which design direction you followed and from which references, which classes anyone can read because of this page, that the page asks for fresh data while it is open, and what you would improve next.
