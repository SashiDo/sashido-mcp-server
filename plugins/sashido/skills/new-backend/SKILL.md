---
name: new-backend
description: Create a working backend on SashiDo for an app from a plain description of what the app does. Use when a web or mobile app has no backend yet and needs accounts, stored data, sharing between users, or the person says "add a backend", "I need a database", "my app needs sign-in", "where do I keep the data". Creates the app, designs what it stores, sets who may see and change what, writes typed models into the project and connects the client.
---

# A backend from a description

The person describes the app. You leave them with a backend that runs, is locked down, and is connected to their project. Follow the rules in the `backend` skill: their words, one plan and one "yes", secrets stay with them, an honest summary at the end.

## 1. Understand what the app needs

Read the project first: the screens, forms and models already there say most of it. From them and from what the person said, work out:

- the things the app stores (people, notes, orders…) and what each one holds;
- who may see and change each thing: everyone, anyone signed in, only its owner, the people it is shared with, an admin.

Ask only what you can't work out, at most two or three questions, in their words. Always worth asking if unknown:

- **Where most of the users are**: Europe, North America, Japan or Australia. It decides where the backend runs and can't be changed later by you.
- Anything about access you would otherwise guess: "can someone a note is shared with edit it, or only read it?"

If what they describe is a task list, a sales pipeline, a support desk, events, bookings or a content calendar, there is a ready-made class for it (`list_class_templates`): the same as the Dashboard's, with its fields, a coloured status, a team view that opens as a kanban or a calendar, comments, locked to signed-in users. Offer it in the plan ("a **Support tickets** class, ready as a kanban") and make it with `create_class_from_template`; adapt it after with `add_field` if they need more. Example rows only if they want to try it.

## 2. Show the plan and wait for "yes"

In plain words, no table of types:

> Here is what I'll set up, in Europe:
> - **People** sign up with email and password.
> - **Notes**: a title, the text, and who wrote it. Only the author sees and changes a note.
> - **Sharing**: a note can be shared with other people, who can read it.
> Nobody can read or add anything without signing in. Shall I go ahead?

Mention that a new app counts toward their plan.

## 3. Build it

1. A new app, or one they have: this is the person's choice, asked in the plan, never yours (see the `backend` skill). For a new one: `create_app` with the name and the region (`eu`, `us`, `jp` or `au`). Use the name the person gave the project; ask if there is none. If the person already has an app for this, or `create_app` is not among your tools (a token limited to some apps can't create one), build in the existing app: `list_apps`, and ask which one if it isn't obvious. Then read what is already there with `list_classes` before adding anything.
2. `create_class` for each thing the app stores, with its fields. Use a pointer to the user for "who wrote it": `{"type": "Pointer", "targetClass": "_User"}`. Don't create a class for people: accounts exist already (`_User`); add fields to it with `add_field` only if needed.
3. `create_class` makes a class closed from the first moment: only signed-in users may read and write it, and nobody adds fields from a client. Pass `access: "public"` only for what the plan said everyone may see, and `access: "serverOnly"` for what no client should touch (a list of emails, payments). Change it later with `update_class_permissions`. For the first records of a class (a menu, a catalog) use `create_objects`: many in one call.
4. Close the two things every new app leaves open on accounts (`_User`): anyone can list the users, and anyone can add fields to them. With `update_class_permissions` on `_User`, require a signed-in user for `find` and close `addField`; leave the rest as it is, so signing up and signing in keep working. On an app that already has users, look at how the client uses the list of users first, and ask.
5. Check each class with `get_class_permissions`: read back what is really set, don't assume. Every class `list_classes` shows, not only the ones you just made: in an app that existed before, a class left open by earlier work is yours to report now.
6. **Safe sign-in, without being asked.** An app with accounts gets these with `update_app_settings`, as part of the plan, not as an option:
   - passwords of at least 8 characters with a letter and a digit, and not the username (`users.passwordPolicy`: `validatorPattern` `^(?=.*[A-Za-z])(?=.*\\d).{8,}$`, `doNotAllowUsername: true`);
   - an account locks for a while after repeated wrong passwords (`users.accountLockout`: `threshold: 5`, `durationMinutes: 15`);
   - sessions end when the password is reset (`users.revokeSessionOnPasswordReset: true`).
   Make the sign-up screen say the password rule, so a refusal is no surprise. Say in the summary what you set.
7. **People with more rights (an admin, an editor) are a role**, never a field on the user that a client could set. `create_role`, then `add_user_to_role` for the account the person names: they sign up in the app first and tell you which account is theirs. Never write code that lets a user make themselves an admin, not even "the first one to ask". Give the role its access with `update_class_permissions`, and in server code with a validator (`requireAnyUserRoles: ["admin"]`, see the `server-code` skill).

### "Only its owner", "only those it is shared with"

Class permissions say which kind of person may do an operation, not which object. Per-object privacy needs each object to carry who may access it (its ACL):

- In the client code you write, set it when the object is saved: readable and writable by the current user, plus read access for the people it is shared with.
- That alone trusts the client. To enforce it on the server, a `beforeSave` rule in the server code sets the owner and the access from the signed-in user, whatever the client sent. Write it with the `server-code` skill, which has the rule ready and the way to try it as two different users. It needs a token that may write code.
- If you could not add the server rule, say so in the summary: "privacy is set by your app when it saves; a rule on the server that enforces it is still to add." Never report it as enforced when it is not.

## 4. Connect the project

1. `generate_types` with the client's language: `typescript`, `swift`, `kotlin` or `dart`. Put the result where the project keeps its models; tell the person the file.
2. The client needs three values, and `get_app` gives all three: the app ID, the client key (the JavaScript key for a web app, the .NET key for Unity) and the API URL (`serverUrl`; `publicServerUrl` if the app has its own domain). Put them where the project keeps configuration (an environment file, following what the project already does), and initialize the Parse SDK once at startup from it. These are public values: every client app is shipped with them. The master key is never given to you and must never be in a client. If `get_app` returns no keys, the person copies them from the SashiDo Dashboard, App Settings › Security & Keys.
3. If the project has no Parse SDK yet, add the one for its platform and say that you did.
4. Write or adjust the sign-up, sign-in and the first save and query against the typed models, if the person asked for working screens.

### A page that shows it working

When the person asked for a page they can open, or the app is new and has nothing to look at yet, read `first-page.md` in this skill and use the page in `first-page-file.md`: a finished page that shows the app's real rows and moves when a row changes. You fill in which classes it shows; you do not design one. It needs a token that may write code. Without one, say so and go on.

## 5. Check your own work

Call `get_app_advice`. Fix what it reports about the classes you made. Then, if you can, run the app or a small script: sign up, save one object, read it back, and try to read it without signing in, which must fail.

## 6. Say what is true now

> **Your backend is running** in Europe.
> It stores: people, notes, and who a note is shared with.
> Only signed-in people can use it. A note is visible to its author and to those it is shared with.
> Your project has the typed models in `src/models/` and is connected.
> Checked: signing up, saving a note, and that nobody reads it without signing in.
> Left for you: nothing. You can see the data in the SashiDo Dashboard under Database.

List anything you did not do or could not check.
