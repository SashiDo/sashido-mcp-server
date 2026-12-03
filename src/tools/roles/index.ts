import { z } from 'zod';
import { ToolContext, ToolServer } from '../../context.js';

/**
 * Roles: named groups of an app's users ("admin", "editor") that permissions
 * can be given to. A role is made closed: only the server (the master key)
 * can change who is in it, so nobody makes themselves an admin from a client.
 */

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const failed = (t: string) => ({ ...text(t), isError: true });

const appObjectId = z.string().describe('The application object ID');
const roleName = z.string().regex(/^[A-Za-z0-9_\- ]+$/).describe('The role\'s name, e.g. "admin": letters, digits, spaces, - and _');
const userId = z.string().describe("The user's objectId (from query_objects on _User)");

interface Role {
  objectId: string;
  name: string;
}

export function registerRoleTools(server: ToolServer, ctx: ToolContext): void {
  const findRole = async (app: string, name: string): Promise<Role | null> => {
    const found = await ctx.parse(app).queryObjects('_Role', { where: { name }, limit: 1 });
    return (found.results[0] as unknown as Role) || null;
  };
  const members = (role: Role) => ({
    $relatedTo: { object: { __type: 'Pointer', className: '_Role', objectId: role.objectId }, key: 'users' },
  });

  server.tool(
    'list_roles',
    'The roles of an app (named groups of users, like "admin") with how many users each has. Use it before giving a permission to a role or adding someone to one.',
    { appObjectId },
    async (args) => {
      const parse = ctx.parse(args.appObjectId);
      const roles = (await parse.queryObjects('_Role', { limit: 200, order: 'name' })).results as unknown as Role[];
      if (!roles.length) {
        return text('This app has no roles. create_role makes one, e.g. "admin".');
      }
      const lines = await Promise.all(
        roles.map(async (role) => {
          const count = (await parse.queryObjects('_User', { where: members(role), limit: 0, count: true })).count ?? 0;
          return `${role.name}: ${count} user${count === 1 ? '' : 's'}`;
        }),
      );
      return text(lines.join('\n'));
    },
  );

  server.tool(
    'create_role',
    'Create a role: a named group of users that permissions can be given to, e.g. "admin" for the people who may see everything. It is made closed: only the server can change who is in it, never a client. Give it users with add_user_to_role, and give the role access with update_class_permissions or in server code.',
    { appObjectId, name: roleName },
    async (args) => {
      if (await findRole(args.appObjectId, args.name)) {
        return text(`The role "${args.name}" exists already.`);
      }
      await ctx.parse(args.appObjectId).createObject('_Role', { name: args.name, ACL: {} });
      return text(`Role "${args.name}" created, with nobody in it. add_user_to_role puts a user in.`);
    },
  );

  server.tool(
    'add_user_to_role',
    'Put a user into a role, e.g. make someone an admin. The person gets everything that role may do: say who and which role before calling it.',
    { appObjectId, name: roleName, userId },
    async (args) => {
      const role = await findRole(args.appObjectId, args.name);
      if (!role) {
        return failed(`There is no role "${args.name}". create_role makes it.`);
      }
      const parse = ctx.parse(args.appObjectId);
      const user = (await parse.queryObjects('_User', { where: { objectId: args.userId }, limit: 1, keys: 'username' })).results[0];
      if (!user) {
        return failed(`There is no user with the id ${args.userId}: nothing was changed.`);
      }
      await parse.updateObject('_Role', role.objectId, {
        users: { __op: 'AddRelation', objects: [{ __type: 'Pointer', className: '_User', objectId: args.userId }] },
      });
      return text(`${(user as { username?: string }).username || args.userId} is now in the role "${args.name}".`);
    },
  );

  server.tool(
    'remove_user_from_role',
    'Take a user out of a role. They lose what that role may do; their account stays.',
    { appObjectId, name: roleName, userId },
    async (args) => {
      const role = await findRole(args.appObjectId, args.name);
      if (!role) {
        return failed(`There is no role "${args.name}".`);
      }
      await ctx.parse(args.appObjectId).updateObject('_Role', role.objectId, {
        users: { __op: 'RemoveRelation', objects: [{ __type: 'Pointer', className: '_User', objectId: args.userId }] },
      });
      return text(`The user ${args.userId} is no longer in the role "${args.name}".`);
    },
  );

  server.tool(
    'list_role_members',
    'The users in a role: who is an admin, who is an editor.',
    { appObjectId, name: roleName },
    async (args) => {
      const role = await findRole(args.appObjectId, args.name);
      if (!role) {
        return failed(`There is no role "${args.name}".`);
      }
      const users = (await ctx.parse(args.appObjectId).queryObjects('_User', { where: members(role), limit: 200, keys: 'username,email' }))
        .results as Array<{ objectId: string; username?: string; email?: string }>;
      if (!users.length) {
        return text(`Nobody is in the role "${args.name}".`);
      }
      return text([`In the role "${args.name}" (${users.length}):`, ...users.map((u) => `  ${u.username || u.email || '(no name)'}  ${u.objectId}`)].join('\n'));
    },
  );
}
