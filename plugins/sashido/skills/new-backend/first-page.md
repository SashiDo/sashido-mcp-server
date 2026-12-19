# The first screen of their product

A backend nobody can see is hard to be glad about. When the person asked for a page they can open, or the app is new and has nothing to look at yet, they get the first screen of **their** product, on their real data, online in their app.

This file says what the result must be. How you get there is yours: use everything you can do and everything you can reach.

## The result

- **It catches them.** Their mood, the spirit of the product, what the idea means to them. Listen to how they talk about it; the page should feel like their idea made real, better than they pictured it. They should leave feeling they have grown wings, and that with this behind them nothing stops them.
- **It is theirs alone.** Made for this person, this business and this idea. Two people with two ideas get two pages that share nothing but that they work. If the page could belong to another product, it is not done.
- **It looks like the work of a strong designer who studied this kind of business.** Design is a matter of taste, so it is not guessed and not reused: it comes from looking at how the best products and the best published design work in this category are made today, and then making something of its own for this product. Never a generated-looking page, and never one page reshaped for the next person. The person should be surprised that it is this good, and proud to show it.
- **It is the product, not a view of its data.** Its name, its voice, its own words, the thing its user came to do. The person's real rows are what it shows.
- **They can use it.** Whoever it is for does the main thing it promises: votes, books, orders, writes. When that belongs to a person, signing in is part of the page, and the app's permissions or a cloud function let a signed-in person do just that. A page that only shows is a fine first minute, and they can look at it while you go on; it is not the product yet, so say which it is.
- **Something in it is alive.** A change in the data is seen on the page while someone watches, and it means something in this product.
- **It works** where its users are: on a phone and on a laptop, quickly, readable by everyone.
- **It is in front of them fast.** From their yes to a page they can open: two to three minutes, not ten. Nobody waits for a design. Spend the time where it shows. If more time would make it better, they see it first and it gets better while they look. A change to a page that is up sends only what changes (`edit_code_file`), never the whole page again.
- **The person had a say.** They knew the direction before it was built, in a few plain lines, and could change it. If they have a brand already, it leads.

When it is online, give them the address, and while they look, change something real in their data and tell them what to watch. That moment is the point of all of it.

## The craft, where the right answer is known

Taste is theirs and yours. This part is not taste: it is what a professional delivers without being asked, to today's standard, whatever the design.

- **Sound technically.** Correct, meaningful markup; no errors in the browser; nothing that jumps while it loads; it still says something useful when the data is slow, empty or cannot be read.
- **Fast.** Light to load and quick to show on an ordinary phone connection; pictures in the right size and format; nothing loaded that the page does not need.
- **Found and shared well.** A real title and description, the language set, one main heading and an order of headings that makes sense, and a proper preview when the address is sent to someone or posted (title, description, picture). What search engines need to understand the page, when the product is one people search for.
- **For everyone.** Enough contrast, text that can be made larger, everything reachable by keyboard, pictures described, movement that respects a person who asked for less of it.
- **At home on every screen.** Phone first where its users are on phones.
- **Finished.** Its own icon in the browser tab, its own words everywhere, no placeholder text, no leftover of how it was made.

If you know a better practice than what is written here, follow the better one.

## What does not bend

These are not about taste, so they are not yours to weigh:

- **A visitor sees only what anyone may see.** The page is opened by people who are not signed in. Show a class there only when the plan said everyone may read it, and open exactly reading (`find`, `get`, `count` with `update_class_permissions`), never writing for a visitor, never `access: "public"` for this. Writing is for whoever signed in. Never open a class to make the page better. What belongs to one person is shown after they sign in. Read the permissions back with `get_class_permissions`.
- **Nothing secret in the page.** The app ID and the JavaScript key from `get_app`, and nothing else. What comes from a row is put on the page as text, never as markup.
- **Nobody else's work passed off as theirs.** Other products and published designs are for learning what good looks like; their text, pictures, logos and names are not taken.
- **Their app is not broken by it.** If the app has a front page already, it is not replaced without their word. How files get into the app is in `server-code` and `frontend`.
- **The truth at the end.** What you made and what you based it on, which classes anyone can now read because of this page, what you could not do or check, and what you would improve next.
