#!/usr/bin/env node
// Fills a local Taskora instance with sample people and tasks for a demo.
//
// Everything goes through the public API, so every rule (validation, roles,
// soft delete, activity history) applies as it does for a real user.
//
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... DEMO_PASSWORD=... node scripts/demo-seed.mjs
//
// API_URL defaults to http://localhost:5259. The script refuses any host other
// than localhost or 127.0.0.1, so sample accounts never reach a shared server.
// A second run creates nothing new: it stops when the sample tasks are already there.

const apiUrl = new URL(process.env.API_URL ?? "http://localhost:5259");
const { ADMIN_EMAIL, ADMIN_PASSWORD, DEMO_PASSWORD } = process.env;

function fail(message) {
  console.error(`demo-seed: ${message}`);
  process.exit(1);
}

if (!["localhost", "127.0.0.1", "[::1]"].includes(apiUrl.hostname)) {
  fail(`refusing to seed ${apiUrl.origin}: only a local API is allowed.`);
}
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  fail("set ADMIN_EMAIL and ADMIN_PASSWORD to the seeded admin account.");
}
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) {
  fail("set DEMO_PASSWORD (at least 8 characters) for the sample users.");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(method, path, token, body, attempt = 1) {
  const response = await fetch(new URL(path, apiUrl), {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  // Sign-in and sign-up are rate limited per IP; wait as the API asks, then try once more.
  if (response.status === 429 && attempt === 1) {
    const seconds = Math.min(
      Number(response.headers.get("Retry-After")) || 60,
      120,
    );
    console.log(`demo-seed: rate limited, waiting ${seconds}s...`);
    await sleep(seconds * 1000);
    return call(method, path, token, body, attempt + 1);
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    const error = new Error(
      `${method} ${path} failed: ${response.status} ${problem.title ?? ""}`.trim(),
    );
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

async function signIn(email, password) {
  return (await call("POST", "/api/auth/login", null, { email, password }))
    .token;
}

// Registers a sample user, or signs in when the account already exists.
async function person(fullName, email) {
  try {
    const session = await call("POST", "/api/auth/register", null, {
      fullName,
      email,
      password: DEMO_PASSWORD,
    });
    return { token: session.token, id: session.user.id };
  } catch (error) {
    if (error.status !== 409) throw error;
    const token = await signIn(email, DEMO_PASSWORD);
    return { token, id: (await call("GET", "/api/users/me", token)).id };
  }
}

function inDays(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function main() {
  const admin = await signIn(ADMIN_EMAIL, ADMIN_PASSWORD);

  const existing = await call(
    "GET",
    `/api/tasks?search=${encodeURIComponent("Build the login API")}`,
    admin,
  );
  if (existing.totalCount > 0) {
    console.log(
      "demo-seed: the sample tasks are already there; nothing to do.",
    );
    return;
  }

  const categoryIds = new Map();
  for (const category of await call("GET", "/api/categories", admin)) {
    categoryIds.set(category.name.toLowerCase(), category.id);
  }
  for (const name of ["Development", "Design", "Marketing", "Personal"]) {
    if (!categoryIds.has(name.toLowerCase())) {
      categoryIds.set(
        name.toLowerCase(),
        (await call("POST", "/api/categories", admin, { name })).id,
      );
    }
  }
  const category = (name) => categoryIds.get(name.toLowerCase());

  const sara = await person("Sara Ali", "sara@demo.test");
  const bilal = await person("Bilal Ahmed", "bilal@demo.test");
  const hina = await person("Hina Raza", "hina@demo.test");
  await person("Usman Tariq", "usman@demo.test");

  // [creator token, task, status to move it to]
  const tasks = [
    [
      admin,
      {
        title: "Build the login API",
        description: "JWT with refresh on expiry.",
        priority: "High",
        categoryId: category("Development"),
        dueDate: inDays(2),
        assignedToUserId: sara.id,
      },
      sara,
      "InProgress",
    ],
    [
      admin,
      {
        title: "Fix the checkout crash",
        priority: "Critical",
        categoryId: category("Development"),
        dueDate: inDays(1),
        assignedToUserId: bilal.id,
      },
      bilal,
      "InProgress",
    ],
    [
      admin,
      {
        title: "Design the onboarding screens",
        priority: "Medium",
        categoryId: category("Design"),
        dueDate: inDays(6),
        assignedToUserId: hina.id,
      },
      hina,
      "InProgress",
    ],
    [
      admin,
      {
        title: "Plan the January campaign",
        priority: "Medium",
        categoryId: category("Marketing"),
        dueDate: inDays(9),
      },
    ],
    [
      admin,
      {
        title: "Review the security checklist",
        priority: "Critical",
        categoryId: category("Development"),
        dueDate: inDays(1),
      },
    ],
    [
      sara.token,
      {
        title: "Write unit tests for the task service",
        priority: "High",
        categoryId: category("Development"),
        dueDate: inDays(3),
      },
      sara,
      "InProgress",
    ],
    [
      sara.token,
      {
        title: "Prepare the sprint demo",
        description: "Show the dashboards and the Kanban board.",
        priority: "High",
        categoryId: category("Development"),
        dueDate: inDays(0),
      },
    ],
    [
      sara.token,
      {
        title: "Update the API documentation",
        priority: "Medium",
        categoryId: category("Development"),
        dueDate: inDays(1),
      },
      sara,
      "Completed",
    ],
    [
      sara.token,
      {
        title: "Renew gym membership",
        priority: "Low",
        categoryId: category("Personal"),
      },
      sara,
      "Completed",
    ],
    [
      bilal.token,
      {
        title: "Optimise the dashboard queries",
        priority: "High",
        categoryId: category("Development"),
        dueDate: inDays(5),
      },
    ],
    [
      bilal.token,
      {
        title: "Set up error alerts",
        priority: "Medium",
        categoryId: category("Development"),
      },
      bilal,
      "Completed",
    ],
    [
      hina.token,
      {
        title: "Create the app icon set",
        priority: "Low",
        categoryId: category("Design"),
        dueDate: inDays(12),
      },
      hina,
      "Completed",
    ],
    [
      hina.token,
      {
        title: "Social media banner",
        priority: "Medium",
        categoryId: category("Marketing"),
        dueDate: inDays(2),
      },
    ],
  ];

  for (const [token, task, mover, status] of tasks) {
    const created = await call("POST", "/api/tasks", token, task);
    if (status) {
      await call("PATCH", `/api/tasks/${created.id}/status`, mover.token, {
        status,
      });
    }
  }

  console.log(
    `Seeded ${tasks.length} tasks for 4 sample users (sara@, bilal@, hina@, usman@demo.test).`,
  );
}

main().catch((error) => fail(error.message));
