import path from "node:path";
import {
  DEMO_ALBUM_ASSETS,
  getDemoAlbumAsset,
  upgradeDemoSpread,
} from "@/lib/demo-album";
import {
  createId,
  hmacDigest,
  createShareToken,
  hashPassword,
  hashShareToken,
  nowIso,
  slugify,
  verifyPassword,
} from "@/server/security";
import {
  detectImageDimensions,
  estimatePdfPageCount,
  isPdfFile,
  pdfPagePlaceholderSvg,
  signedAssetUrl,
  validateUploadFile,
  writeStoredAsset,
  removeStoredAsset,
} from "@/server/storage";
import { PLAN_LIMITS } from "@/server/billing";
import type {
  AlbumVersion,
  Approval,
  ApprovalDecision,
  Client,
  Comment,
  EmailEventType,
  Project,
  ProjectDetail,
  ProjectSummary,
  ProofAlbumData,
  ProofSession,
  ShareLink,
  Spread,
  Studio,
  SubscriptionPlan,
  User,
} from "@/server/types";

import {
  DEMO_USER_ID,
  clearDemoWorkspace,
  loadWorkspace,
  insertWorkspace,
  writeWorkspace as writeData,
  SaveConflict,
  isCloud,
} from "./workspace";
export { DEMO_USER_ID };
export const DEMO_STUDIO_ID = "studio_evergreen";
export const DEMO_SHARE_TOKEN = "demo-proof-token";

function createSeedData(): ProofAlbumData {
  const createdAt = "2026-05-11T12:00:00.000Z";

  const users: User[] = [
    {
      id: DEMO_USER_ID,
      email: "demo@proofalbum.test",
      name: "Avery Stone",
      createdAt,
    },
  ];

  const studios: Studio[] = [
    {
      id: DEMO_STUDIO_ID,
      ownerUserId: DEMO_USER_ID,
      name: "Evergreen & Gold Studio",
      slug: "evergreen-gold",
      brandColor: "#0f766e",
      logoUrl: "",
      createdAt,
    },
  ];

  const clients: Client[] = [
    {
      id: "client_harper",
      studioId: DEMO_STUDIO_ID,
      name: "Maya Harper",
      email: "maya.harper@example.com",
      phone: "+1 555 0184",
      createdAt,
    },
  ];

  const projects: Project[] = [
    {
      id: "project_harper_album",
      studioId: DEMO_STUDIO_ID,
      clientId: "client_harper",
      title: "Harper Wedding Album",
      status: "active",
      createdAt,
    },
  ];

  const albumVersions: AlbumVersion[] = [
    {
      id: "version_harper_v1",
      projectId: "project_harper_album",
      versionNumber: 1,
      status: "changes_requested",
      createdAt,
    },
  ];

  const spreads: Spread[] = DEMO_ALBUM_ASSETS.map((asset, index) => ({
    id: asset.spreadId,
    albumVersionId: "version_harper_v1",
    storageKey: asset.storageKey,
    thumbnailKey: asset.storageKey,
    filename: asset.filename,
    width: asset.width,
    height: asset.height,
    mimeType: "image/webp",
    sizeBytes: asset.sizeBytes,
    sortOrder: index + 1,
    createdAt,
  }));

  const comments: Comment[] = [
    {
      id: "comment_01",
      spreadId: "spread_ceremony",
      albumVersionId: "version_harper_v1",
      authorName: "Maya Harper",
      authorEmail: "maya.harper@example.com",
      body: "Can we swap this ceremony detail for the wider aisle photo?",
      x: 0.63,
      y: 0.42,
      createdAt: "2026-05-11T12:20:00.000Z",
    },
    {
      id: "comment_02",
      spreadId: "spread_reception",
      albumVersionId: "version_harper_v1",
      authorName: "Maya Harper",
      authorEmail: "maya.harper@example.com",
      body: "Approved. This reception spread feels perfect.",
      resolvedAt: "2026-05-11T13:04:00.000Z",
      createdAt: "2026-05-11T12:35:00.000Z",
    },
  ];

  const shareLinks: ShareLink[] = [
    {
      id: "share_demo",
      projectId: "project_harper_album",
      albumVersionId: "version_harper_v1",
      tokenHash: hashShareToken(DEMO_SHARE_TOKEN),
      createdAt,
      lastViewedAt: "2026-05-11T12:45:00.000Z",
    },
  ];

  return {
    users,
    studios,
    studioMembers: [
      {
        id: "member_demo_owner",
        studioId: DEMO_STUDIO_ID,
        userId: DEMO_USER_ID,
        role: "owner",
        createdAt,
      },
    ],
    clients,
    projects,
    albumVersions,
    spreads,
    shareLinks,
    comments,
    approvals: [],
    subscriptions: [
      {
        id: "sub_demo",
        studioId: DEMO_STUDIO_ID,
        plan: "starter",
        status: "trialing",
        currentPeriodEnd: "2026-06-10T12:00:00.000Z",
        createdAt,
      },
    ],
    emailEvents: [
      {
        id: "email_demo_share",
        studioId: DEMO_STUDIO_ID,
        projectId: "project_harper_album",
        to: "maya.harper@example.com",
        subject: "Your album proof is ready",
        type: "share_link",
        createdAt: "2026-05-11T12:10:00.000Z",
      },
    ],
  };
}

function upgradeDemoData(data: ProofAlbumData) {
  data.spreads = data.spreads.map(upgradeDemoSpread);
  return data;
}

export async function resetDemoData() {
  if (isCloud()) throw new Error("Cloud workspaces cannot be seeded.");
  clearDemoWorkspace();
  const existing = await loadWorkspace(DEMO_USER_ID);
  const seed = createSeedData();
  if (existing) await writeData(Object.assign(existing, seed));
  else await insertWorkspace(DEMO_USER_ID, seed);
  return seed;
}

export async function readData(owner = DEMO_USER_ID): Promise<ProofAlbumData> {
  const data = await loadWorkspace(owner);
  if (data) return upgradeDemoData(data);
  if (owner !== DEMO_USER_ID) throw new Error("Workspace unavailable");
  try {
    await insertWorkspace(owner, createSeedData());
  } catch (e) {
    if (!(e instanceof SaveConflict)) throw e;
  }
  const seeded = await loadWorkspace(owner);
  if (!seeded) throw new Error("Demo unavailable");
  return seeded;
}

export function accountId(email: string) {
  return (
    "user_" + hmacDigest("account:" + email.trim().toLowerCase()).slice(0, 32)
  );
}

export async function registerStudio(
  name: string,
  email: string,
  password: string,
) {
  const id = accountId(email);
  if (
    email.toLowerCase() === "demo@proofalbum.test" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error("Invalid credentials");
  const studioId = id.replace("user_", "studio_");
  const createdAt = nowIso();
  await insertWorkspace(id, {
    users: [{ id, email: email.toLowerCase(), name, createdAt }],
    credential: hashPassword(password),
    studios: [
      { id: studioId, ownerUserId: id, name, slug: slugify(name), createdAt },
    ],
    studioMembers: [
      {
        id: createId("member"),
        studioId,
        userId: id,
        role: "owner",
        createdAt,
      },
    ],
    subscriptions: [
      {
        id: createId("sub"),
        studioId,
        plan: "free",
        status: "active",
        createdAt,
      },
    ],
    clients: [],
    projects: [],
    albumVersions: [],
    spreads: [],
    comments: [],
    approvals: [],
    shareLinks: [],
    emailEvents: [],
  });
  return id;
}

export async function authenticateStudio(email: string, password: string) {
  const id = accountId(email);
  const data = await loadWorkspace(id);
  if (!data?.credential) {
    hashPassword(password);
    return null;
  }
  return verifyPassword(password, data.credential)
    ? { id, version: data.users[0].sessionVersion ?? 0 }
    : null;
}

function proofOwner(token: string) {
  return /^(user_[a-f0-9]{32})[.]/.exec(token)?.[1] || DEMO_USER_ID;
}

// Sample reviews must never change another visitor's demo, even after approval.
async function proofData(token: string, mutate = false) {
  if (token === DEMO_SHARE_TOKEN && process.env.NODE_ENV !== "test") {
    const jar = await (await import("next/headers")).cookies();
    let key = jar.get("sample_review")?.value;
    if (!key || !/^sample_[a-f0-9]{32}$/.test(key)) {
      if (!mutate) return readData();
      key = "sample_" + hmacDigest(createShareToken()).slice(0, 32);
      jar.set("sample_review", key, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/proof",
        maxAge: 3600,
      });
    }
    const workspace = await loadWorkspace(key);
    if (workspace) return workspace;
    const seed = await readData();
    if (!mutate) return seed;
    seed.users[0].id = key;
    seed.studios[0].ownerUserId = key;
    seed.studioMembers[0].userId = key;
    await insertWorkspace(key, seed);
    return loadWorkspace(key);
  }
  const id = proofOwner(token);
  if (id === DEMO_USER_ID) return readData();
  return loadWorkspace(id);
}

function assertEditable(version: AlbumVersion) {
  if (version.approvedAt || version.status === "approved")
    throw new Error("Approved albums are locked. Create a revised version.");
}

function revision(data: ProofAlbumData, version: AlbumVersion) {
  const spreads = data.spreads
    .filter((s) => s.albumVersionId === version.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return hmacDigest(
    JSON.stringify([
      version.id,
      spreads.map((s) => [s.id, s.storageKey, s.sortOrder]),
    ]),
  );
}

function getStudioIdForUser(data: ProofAlbumData, userId: string) {
  const membership = data.studioMembers.find(
    (member) => member.userId === userId,
  );
  if (!membership) {
    throw new Error("No studio found for user.");
  }

  return membership.studioId;
}

function assertProjectAccess(
  data: ProofAlbumData,
  userId: string,
  projectId: string,
) {
  const studioId = getStudioIdForUser(data, userId);
  const project = data.projects.find(
    (item) => item.id === projectId && item.studioId === studioId,
  );

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
}

function projectClient(data: ProofAlbumData, project: Project) {
  const client = data.clients.find((item) => item.id === project.clientId);
  if (!client) {
    throw new Error("Client not found.");
  }

  return client;
}

function projectStudio(data: ProofAlbumData, project: Project) {
  const studio = data.studios.find((item) => item.id === project.studioId);
  if (!studio) {
    throw new Error("Studio not found.");
  }

  return studio;
}

function canUseShareLink(
  shareLink: ShareLink,
  password?: string,
  accessGranted = false,
) {
  if (
    shareLink.expiresAt &&
    new Date(shareLink.expiresAt).getTime() < Date.now()
  ) {
    return false;
  }

  if (accessGranted) {
    return true;
  }

  return verifyPassword(password || "", shareLink.passwordHash);
}

function versionSpreads(data: ProofAlbumData, versionId: string) {
  return data.spreads
    .filter((spread) => spread.albumVersionId === versionId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((spread) => {
      const sample = getDemoAlbumAsset(spread.storageKey);
      return {
        ...spread,
        signedUrl: sample?.src || signedAssetUrl(spread.storageKey),
        thumbnailUrl:
          sample?.thumbnailSrc ||
          signedAssetUrl(spread.thumbnailKey || spread.storageKey),
      };
    });
}

function summarizeProject(
  data: ProofAlbumData,
  project: Project,
): ProjectSummary {
  const versions = data.albumVersions
    .filter((version) => version.projectId === project.id)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  const latestVersion = versions[0];
  const spreadIds = latestVersion
    ? data.spreads
        .filter((spread) => spread.albumVersionId === latestVersion.id)
        .map((spread) => spread.id)
    : [];
  const comments = data.comments.filter((comment) =>
    spreadIds.includes(comment.spreadId),
  );
  const approval = latestVersion
    ? data.approvals
        .filter((item) => item.albumVersionId === latestVersion.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    : undefined;

  return {
    ...project,
    client: projectClient(data, project),
    latestVersion,
    spreadCount: spreadIds.length,
    openCommentCount: comments.filter((comment) => !comment.resolvedAt).length,
    approval,
  };
}

function planForStudio(data: ProofAlbumData, studioId: string) {
  return (
    data.subscriptions.find((item) => item.studioId === studioId)?.plan ||
    "free"
  );
}

function assertProjectLimit(data: ProofAlbumData, studioId: string) {
  const plan = planForStudio(data, studioId);
  const limit = PLAN_LIMITS[plan].activeProjects;

  if (limit === "unlimited") {
    return;
  }

  const activeCount = data.projects.filter(
    (project) => project.studioId === studioId && project.status === "active",
  ).length;

  if (activeCount >= limit) {
    throw new Error(
      `${PLAN_LIMITS[plan].label} plan allows ${limit} active album${
        limit === 1 ? "" : "s"
      }. Archive a project or upgrade before creating another.`,
    );
  }
}

function assertStorageLimit(
  data: ProofAlbumData,
  studioId: string,
  incomingBytes: number,
) {
  const plan = planForStudio(data, studioId);
  const limit = PLAN_LIMITS[plan].storageGb;

  if (limit === "unlimited") {
    return;
  }

  const projectIds = data.projects
    .filter((project) => project.studioId === studioId)
    .map((project) => project.id);
  const versionIds = data.albumVersions
    .filter((version) => projectIds.includes(version.projectId))
    .map((version) => version.id);
  const counted = new Set<string>();
  const usedBytes = data.spreads
    .filter(
      (spread) =>
        versionIds.includes(spread.albumVersionId) &&
        !counted.has(spread.storageKey) &&
        counted.add(spread.storageKey),
    )
    .reduce((total, spread) => total + spread.sizeBytes, 0);
  const allowedBytes = limit * 1024 * 1024 * 1024;

  if (usedBytes + incomingBytes > allowedBytes) {
    throw new Error(
      `${PLAN_LIMITS[plan].label} plan includes ${limit} GB storage. Upgrade or remove older spreads before uploading more.`,
    );
  }
}

export async function getUser(userId: string) {
  const data = await loadWorkspace(userId);
  return data?.users.find((user) => user.id === userId);
}

export async function getDashboardData(userId: string) {
  const data = await readData(userId);
  const studioId = getStudioIdForUser(data, userId);
  const studio = data.studios.find((item) => item.id === studioId);

  if (!studio) {
    throw new Error("Studio not found.");
  }

  const projects = data.projects
    .filter((project) => project.studioId === studioId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((project) => summarizeProject(data, project));
  const subscription = data.subscriptions.find(
    (item) => item.studioId === studioId,
  );
  const activeProjects = projects.filter(
    (project) => project.status === "active",
  );
  const totalStorageBytes = [
    ...new Map(data.spreads.map((s) => [s.storageKey, s])).values(),
  ].reduce((total, spread) => total + spread.sizeBytes, 0);

  return {
    studio,
    projects,
    hasRecovery: Boolean(data.recoveryDigest || data.users[0].emailVerifiedAt),
    subscription,
    emailEvents: data.emailEvents
      .filter((event) => event.studioId === studioId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5),
    metrics: {
      activeProjects: activeProjects.length,
      openComments: projects.reduce(
        (total, project) => total + project.openCommentCount,
        0,
      ),
      approvedVersions: data.albumVersions.filter(
        (version) =>
          version.status === "approved" &&
          data.projects.some(
            (project) =>
              project.id === version.projectId && project.studioId === studioId,
          ),
      ).length,
      totalStorageBytes,
    },
  };
}

export async function getProjectDetail(
  userId: string,
  projectId: string,
): Promise<ProjectDetail> {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  const versions = data.albumVersions
    .filter((version) => version.projectId === project.id)
    .sort((a, b) => b.versionNumber - a.versionNumber)
    .map((version) => ({
      ...version,
      spreads: versionSpreads(data, version.id),
      comments: data.comments
        .filter((comment) => comment.albumVersionId === version.id)
        .map((comment) => ({
          ...comment,
          spread: data.spreads.find((spread) => spread.id === comment.spreadId),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      approvals: data.approvals
        .filter((approval) => approval.albumVersionId === version.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      shareLinks: data.shareLinks
        .filter((link) => link.albumVersionId === version.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }));

  return {
    ...project,
    client: projectClient(data, project),
    studio: projectStudio(data, project),
    versions,
    subscription: data.subscriptions.find(
      (item) => item.studioId === project.studioId,
    ),
  };
}

export async function updateStudio(
  userId: string,
  input: { name: string; logoUrl?: string; brandColor?: string },
) {
  const data = await readData(userId);
  const studioId = getStudioIdForUser(data, userId);
  const studio = data.studios.find((item) => item.id === studioId);

  if (!studio) {
    throw new Error("Studio not found.");
  }

  studio.name = input.name;
  studio.slug = slugify(input.name);
  studio.logoUrl = input.logoUrl || "";
  studio.brandColor = input.brandColor || "#0f766e";

  await writeData(data);
  return studio;
}

export async function createProject(
  userId: string,
  input: {
    title: string;
    clientName: string;
    clientEmail: string;
    clientPhone?: string;
  },
) {
  const data = await readData(userId);
  const studioId = getStudioIdForUser(data, userId);
  assertProjectLimit(data, studioId);
  const createdAt = nowIso();
  let client = data.clients.find(
    (item) =>
      item.studioId === studioId &&
      item.email.toLowerCase() === input.clientEmail.toLowerCase(),
  );

  if (!client) {
    client = {
      id: createId("client"),
      studioId,
      name: input.clientName,
      email: input.clientEmail,
      phone: input.clientPhone || "",
      createdAt,
    };
    data.clients.push(client);
  } else {
    client.name = input.clientName;
    client.phone = input.clientPhone || client.phone;
  }

  const project: Project = {
    id: createId("project"),
    studioId,
    clientId: client.id,
    title: input.title,
    status: "active",
    createdAt,
  };

  const version: AlbumVersion = {
    id: createId("version"),
    projectId: project.id,
    versionNumber: 1,
    status: "draft",
    createdAt,
  };

  data.projects.push(project);
  data.albumVersions.push(version);
  await writeData(data);

  return { project, version };
}

export async function archiveProject(userId: string, projectId: string) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  data.shareLinks = data.shareLinks.filter(
    (link) => link.projectId !== projectId,
  );
  project.status = "archived";
  project.archivedAt = nowIso();
  await writeData(data);
  return project;
}

export async function createAlbumVersion(userId: string, projectId: string) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  const existing = data.albumVersions.filter(
    (version) => version.projectId === project.id,
  );
  const version: AlbumVersion = {
    id: createId("version"),
    projectId,
    versionNumber:
      Math.max(0, ...existing.map((item) => item.versionNumber)) + 1,
    status: "draft",
    createdAt: nowIso(),
  };

  if (project.status !== "active") throw new Error("Archived album");
  const previous = existing.sort(
    (a, b) => b.versionNumber - a.versionNumber,
  )[0];
  if (previous) {
    for (const spread of data.spreads.filter(
      (s) => s.albumVersionId === previous.id,
    )) {
      data.spreads.push({
        ...spread,
        previousSpreadId: spread.id,
        id: createId("spread"),
        albumVersionId: version.id,
        createdAt: version.createdAt,
      });
    }
  }
  // A reviewer with an old tab must not approve a superseded draft.
  const retired = new Set(
    existing
      .filter((v) => !v.approvedAt && v.status !== "approved")
      .map((v) => v.id),
  );
  data.shareLinks = data.shareLinks.filter(
    (l) => !retired.has(l.albumVersionId),
  );
  data.albumVersions.push(version);
  await writeData(data);
  return version;
}

export async function uploadSpreads(
  userId: string,
  input: { projectId: string; albumVersionId: string; files: File[] },
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, input.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === input.albumVersionId && item.projectId === project.id,
  );

  if (!version) {
    throw new Error("Album version not found.");
  }
  assertEditable(version);
  if (project.status !== "active") throw new Error("Archived album");

  if (isCloud() && input.files.some(isPdfFile))
    throw new Error("Export PDF pages as images first.");
  if (input.files.length === 0) {
    throw new Error("Choose at least one JPG, PNG, or PDF file.");
  }

  assertStorageLimit(
    data,
    project.studioId,
    input.files.reduce((total, file) => total + file.size, 0),
  );

  const existingSortOrder = data.spreads
    .filter((spread) => spread.albumVersionId === version.id)
    .map((spread) => spread.sortOrder);
  let nextSortOrder = Math.max(0, ...existingSortOrder) + 1;
  const created: Spread[] = [];

  for (const file of input.files) {
    validateUploadFile(file);
    const extension = path.extname(file.name).toLowerCase();
    const bytes = Buffer.from(await file.arrayBuffer());

    if (isPdfFile(file)) {
      const pdfId = createId("pdf");
      const sourceKey = `${project.studioId}/${project.id}/${version.id}/${pdfId}.pdf`;
      const pageCount = estimatePdfPageCount(bytes);

      await writeStoredAsset(sourceKey, bytes);

      for (let page = 1; page <= pageCount; page += 1) {
        const id = createId("spread");
        const storageKey = `${project.studioId}/${project.id}/${version.id}/${id}-pdf-page-${page}.svg`;

        await writeStoredAsset(
          storageKey,
          Buffer.from(
            pdfPagePlaceholderSvg({
              filename: file.name,
              page,
              pageCount,
            }),
          ),
        );

        const spread: Spread = {
          id,
          albumVersionId: version.id,
          storageKey,
          thumbnailKey: storageKey,
          sourceKey,
          sourcePage: page,
          filename: `${file.name} · page ${page}`,
          width: 1400,
          height: 900,
          mimeType: "application/pdf",
          sizeBytes: Math.ceil(file.size / pageCount),
          sortOrder: nextSortOrder,
          createdAt: nowIso(),
        };

        nextSortOrder += 1;
        created.push(spread);
        data.spreads.push(spread);
      }

      continue;
    }

    const id = createId("spread");
    const storageKey = `${project.studioId}/${project.id}/${version.id}/${id}${extension}`;
    const dimensions = detectImageDimensions(bytes, file.type);

    await writeStoredAsset(storageKey, bytes);

    const spread: Spread = {
      id,
      albumVersionId: version.id,
      storageKey,
      thumbnailKey: storageKey,
      filename: file.name,
      width: dimensions.width,
      height: dimensions.height,
      mimeType: file.type,
      sizeBytes: file.size,
      sortOrder: nextSortOrder,
      createdAt: nowIso(),
    };

    nextSortOrder += 1;
    created.push(spread);
    data.spreads.push(spread);
  }

  await writeData(data);
  return created;
}

export async function reorderSpread(
  userId: string,
  input: {
    projectId: string;
    albumVersionId: string;
    spreadId: string;
    direction: "up" | "down";
  },
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, input.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === input.albumVersionId && item.projectId === project.id,
  );

  if (!version) {
    throw new Error("Album version not found.");
  }
  assertEditable(version);
  if (project.status !== "active") throw new Error("Archived album");

  const spreads = data.spreads
    .filter((spread) => spread.albumVersionId === version.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const index = spreads.findIndex((spread) => spread.id === input.spreadId);
  const targetIndex = input.direction === "up" ? index - 1 : index + 1;

  if (index < 0 || targetIndex < 0 || targetIndex >= spreads.length) {
    return spreads;
  }

  const current = spreads[index];
  const target = spreads[targetIndex];
  const currentOrder = current.sortOrder;
  current.sortOrder = target.sortOrder;
  target.sortOrder = currentOrder;

  await writeData(data);
  return spreads;
}

async function removeUnused(
  data: ProofAlbumData,
  keys: (string | undefined)[],
) {
  for (const key of new Set(keys)) {
    if (
      !key ||
      data.spreads.some((s) =>
        [s.storageKey, s.thumbnailKey, s.sourceKey].includes(key),
      )
    )
      continue;
    await removeStoredAsset(key).catch(() =>
      console.warn("Private file cleanup needs attention"),
    );
  }
}
export async function deleteSpread(
  userId: string,
  input: { projectId: string; albumVersionId: string; spreadId: string },
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, input.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === input.albumVersionId && item.projectId === project.id,
  );

  if (!version) {
    throw new Error("Album version not found.");
  }
  assertEditable(version);
  if (project.status !== "active") throw new Error("Archived album");

  const removed = data.spreads.find(
    (s) => s.id === input.spreadId && s.albumVersionId === version.id,
  );
  if (!removed) throw new Error("Spread not found.");
  data.spreads = data.spreads.filter(
    (spread) =>
      !(
        spread.id === input.spreadId &&
        spread.albumVersionId === input.albumVersionId
      ),
  );
  data.comments = data.comments.filter(
    (comment) => comment.spreadId !== input.spreadId,
  );

  const remaining = data.spreads
    .filter((spread) => spread.albumVersionId === version.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  remaining.forEach((spread, index) => {
    spread.sortOrder = index + 1;
  });

  await writeData(data);
  await removeUnused(data, [
    removed.storageKey,
    removed.thumbnailKey,
    removed.sourceKey,
  ]);
}

export async function replaceSpread(
  userId: string,
  input: {
    projectId: string;
    albumVersionId: string;
    spreadId: string;
    file: File;
  },
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, input.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === input.albumVersionId && item.projectId === project.id,
  );
  const spread = data.spreads.find(
    (item) => item.id === input.spreadId && item.albumVersionId === version?.id,
  );

  if (!version || !spread) {
    throw new Error("Spread not found.");
  }
  assertEditable(version);
  if (project.status !== "active") throw new Error("Archived album");

  validateUploadFile(input.file);
  if (isPdfFile(input.file)) {
    throw new Error(
      "Use PDF import to add PDF pages; replace accepts JPG or PNG.",
    );
  }

  const old = [spread.storageKey, spread.thumbnailKey, spread.sourceKey];
  const retained =
    spread.sourceKey ||
    data.spreads.some(
      (s) => s !== spread && s.storageKey === spread.storageKey,
    );
  assertStorageLimit(
    data,
    project.studioId,
    input.file.size - (retained ? 0 : spread.sizeBytes),
  );

  const bytes = Buffer.from(await input.file.arrayBuffer());
  const extension = path.extname(input.file.name).toLowerCase();
  const storageKey = `${project.studioId}/${project.id}/${version.id}/${spread.id}-${createId("replacement")}${extension}`;
  const dimensions = detectImageDimensions(bytes, input.file.type);

  await writeStoredAsset(storageKey, bytes);

  spread.storageKey = storageKey;
  spread.thumbnailKey = storageKey;
  spread.sourceKey = undefined;
  spread.sourcePage = undefined;
  spread.filename = input.file.name;
  spread.mimeType = input.file.type;
  spread.sizeBytes = input.file.size;
  spread.width = dimensions.width;
  spread.height = dimensions.height;

  await writeData(data);
  await removeUnused(data, old);
  return spread;
}

export async function revokeShareLink(
  userId: string,
  projectId: string,
  linkId: string,
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  data.shareLinks = data.shareLinks.filter(
    (l) => l.id !== linkId || l.projectId !== project.id,
  );
  await writeData(data);
}

export async function createShareLink(
  userId: string,
  input: {
    projectId: string;
    albumVersionId: string;
    password?: string;
    expiresAt?: string;
    compare?: boolean;
    remind?: boolean;
  },
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, input.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === input.albumVersionId && item.projectId === project.id,
  );

  if (!version) {
    throw new Error("Album version not found.");
  }

  if (!data.spreads.some((s) => s.albumVersionId === version.id))
    throw new Error("Upload a spread before sharing.");
  if (project.status !== "active") throw new Error("This album is archived.");
  if (input.expiresAt && !(Date.parse(input.expiresAt) > Date.now()))
    throw new Error("Choose a future expiry.");
  if (
    !version.approvedAt &&
    data.albumVersions.some(
      (v) =>
        v.projectId === project.id && v.versionNumber > version.versionNumber,
    )
  )
    throw new Error("Share the latest revision.");
  const previous = previousVersion(data, version);
  const id = createId("share");
  const remind =
    input.remind &&
    !version.approvedAt &&
    userId !== DEMO_USER_ID &&
    data.users.some((u) => u.id === userId && u.emailVerifiedAt);
  const token =
    userId === DEMO_USER_ID
      ? createShareToken()
      : userId +
        "." +
        (remind
          ? hmacDigest("follow-up:" + id).slice(0, 32)
          : createShareToken());
  const link: ShareLink = {
    id,
    comparisonRevision:
      input.compare && previous ? revision(data, previous) : undefined,
    reminderAt: remind
      ? new Date(Date.now() + 72 * 3600000).toISOString()
      : undefined,
    projectId: project.id,
    albumVersionId: version.id,
    tokenHash: hashShareToken(token),
    passwordHash: input.password ? hashPassword(input.password) : undefined,
    expiresAt: input.expiresAt || undefined,
    createdAt: nowIso(),
  };

  if (version.status === "draft") version.status = "shared";
  data.shareLinks.push(link);
  await writeData(data);

  return { link, token };
}

function ownerFromStudio(id: string) {
  if (id === DEMO_STUDIO_ID) return DEMO_USER_ID;
  if (!/^studio_[a-f0-9]{32}$/.test(id)) throw new Error("Unknown studio");
  return id.replace("studio_", "user_");
}

export async function recordEmailEvent(input: {
  studioId: string;
  projectId?: string;
  to: string;
  subject: string;
  type: EmailEventType;
}) {
  const data = await readData(ownerFromStudio(input.studioId));
  data.emailEvents.push({
    id: createId("email"),
    createdAt: nowIso(),
    ...input,
  });
  await writeData(data);
}

function previousVersion(data: ProofAlbumData, v: AlbumVersion) {
  return data.albumVersions.find(
    (item) =>
      item.projectId === v.projectId &&
      item.versionNumber === v.versionNumber - 1,
  );
}

function openNotes(data: ProofAlbumData, id: string) {
  const notes = data.comments.filter(
    (c) => c.albumVersionId === id && !c.resolvedAt,
  );
  return {
    ids: notes.map((c) => c.id),
    digest: notes.length
      ? hmacDigest(
          JSON.stringify(notes.map((c) => [c.id, c.replies?.map((r) => r.id)])),
        )
      : "",
  };
}

function comparison(data: ProofAlbumData, v: AlbumVersion, link: ShareLink) {
  const prior = previousVersion(data, v);
  // Never expose later edits to the earlier draft under an existing grant.
  if (
    !prior ||
    !link.comparisonRevision ||
    link.comparisonRevision !== revision(data, prior)
  )
    return;
  const before = versionSpreads(data, prior.id);
  const matched = new Set<string>();
  const entries = versionSpreads(data, v.id).map((s) => {
    const i = before.findIndex(
      (p) =>
        !matched.has(p.id) &&
        (s.previousSpreadId
          ? p.id === s.previousSpreadId
          : p.storageKey === s.storageKey),
    );
    const p = before[i];
    if (!p) return { id: s.id, changed: true };
    matched.add(p.id);
    return {
      id: s.id,
      before: p.signedUrl,
      previousNumber: i + 1,
      changed: s.storageKey !== p.storageKey,
    };
  });
  return {
    versionNumber: prior.versionNumber,
    entries,
    removed: before.flatMap((s, i) => (matched.has(s.id) ? [] : [i + 1])),
  };
}

export async function getProofByToken(
  token: string,
  password?: string,
  accessGranted = false,
): Promise<ProofSession | null> {
  const data = await proofData(token);
  if (!data) return null;
  const tokenHash = hashShareToken(token);
  const shareLink = data.shareLinks.find(
    (link) => link.tokenHash === tokenHash,
  );

  if (!shareLink || !canUseShareLink(shareLink, password, accessGranted)) {
    return null;
  }

  const project = data.projects.find((item) => item.id === shareLink.projectId);
  const version = data.albumVersions.find(
    (item) =>
      item.id === shareLink.albumVersionId &&
      item.projectId === shareLink.projectId,
  );

  if (!project || !version) {
    return null;
  }

  if (project.status !== "active") return null;
  const saved = data.approvals
    .filter(
      (a) =>
        a.albumVersionId === version.id &&
        a.linkId === shareLink.id &&
        a.revision === revision(data, version),
    )
    .at(-1);

  return {
    studio: projectStudio(data, project),
    linkId: shareLink.id,
    openDigest: openNotes(data, version.id).digest,
    comparison: comparison(data, version, shareLink),
    project,
    client: projectClient(data, project),
    version,
    spreads: versionSpreads(data, version.id),
    comments: data.comments
      .filter((comment) => comment.albumVersionId === version.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    revision: revision(data, version),
    receipt: saved
      ? {
          id: saved.id,
          createdAt: saved.createdAt,
          decision: saved.decision,
          acceptedNotes: saved.acceptedNotes,
        }
      : undefined,
  };
}

export async function addCommentByToken(input: {
  parentId?: string;
  token: string;
  password?: string;
  accessGranted?: boolean;
  spreadId: string;
  revision: string;
  authorName: string;
  authorEmail: string;
  body: string;
  x?: number;
  y?: number;
}) {
  const data = await proofData(input.token, true);
  if (!data) throw new Error("Proofing link not found.");
  const tokenHash = hashShareToken(input.token);
  const shareLink = data.shareLinks.find(
    (link) => link.tokenHash === tokenHash,
  );

  if (
    !shareLink ||
    !canUseShareLink(shareLink, input.password, input.accessGranted)
  ) {
    throw new Error("Proofing link not found.");
  }

  const spread = data.spreads.find(
    (item) =>
      item.id === input.spreadId &&
      item.albumVersionId === shareLink.albumVersionId,
  );

  if (!spread) {
    throw new Error("Spread is not part of this proofing link.");
  }

  const project = data.projects.find((item) => item.id === shareLink.projectId);
  if (!project) {
    throw new Error("Project not found.");
  }

  const studio = projectStudio(data, project);
  const owner = data.users.find((user) => user.id === studio.ownerUserId);
  const current = data.albumVersions.find(
    (v) => v.id === shareLink.albumVersionId,
  );
  if (!current || project.status !== "active") throw new SaveConflict();
  if (current.approvedAt || current.status === "approved")
    throw new SaveConflict();
  if (input.revision !== revision(data, current)) throw new SaveConflict();
  const comment: Comment = {
    id: createId("comment"),
    spreadId: spread.id,
    albumVersionId: shareLink.albumVersionId,
    authorName: input.authorName,
    authorEmail: input.authorEmail,
    body: input.body,
    x: input.x,
    y: input.y,
    createdAt: nowIso(),
  };

  if (input.parentId) {
    const parent = data.comments.find(
      (c) =>
        c.id === input.parentId &&
        c.spreadId === spread.id &&
        c.albumVersionId === current.id,
    );
    if (!parent || parent.resolvedAt) throw new SaveConflict();
    (parent.replies ??= []).push({
      id: comment.id,
      authorName: comment.authorName,
      body: comment.body,
      createdAt: comment.createdAt,
      role: "client",
    });
  } else data.comments.push(comment);
  data.emailEvents.push({
    id: createId("email"),
    studioId: studio.id,
    projectId: project.id,
    to: owner?.email || "studio@example.com",
    subject: `New comment on ${project.title}`,
    type: "new_comment",
    createdAt: nowIso(),
  });

  await writeData(data);
  await notifyOwner(owner, project.id, "New album comment");
  return comment;
}

async function notifyOwner(
  owner: User | undefined,
  projectId: string,
  subject: string,
) {
  if (!owner?.emailVerifiedAt) return;
  try {
    const { deliver } = await import("./email");
    await deliver(
      owner.email,
      subject,
      "<p>" +
        subject +
        '.</p><p><a href="' +
        process.env.APP_URL +
        "/dashboard/projects/" +
        projectId +
        '">Review in your studio</a></p>',
    );
  } catch {
    console.warn("Studio notification failed");
  }
}

export async function submitDecisionByToken(input: {
  reviewed?: string[];
  acceptedDigest?: string;
  token: string;
  password?: string;
  accessGranted?: boolean;
  clientName: string;
  clientEmail: string;
  revision: string;
  confirmed: boolean;
  decision: ApprovalDecision;
  message?: string;
  ipHash?: string;
}) {
  const data = await proofData(input.token, true);
  if (!data) throw new Error("Proofing link not found.");
  const shareLink = data.shareLinks.find(
    (link) => link.tokenHash === hashShareToken(input.token),
  );

  if (
    !shareLink ||
    !canUseShareLink(shareLink, input.password, input.accessGranted)
  ) {
    throw new Error("Proofing link not found.");
  }

  const project = data.projects.find((item) => item.id === shareLink.projectId);
  const version = data.albumVersions.find(
    (item) => item.id === shareLink.albumVersionId,
  );

  if (!project || !version) {
    throw new Error("Proofing record not found.");
  }

  if (project.status !== "active" || version.projectId !== project.id)
    throw new SaveConflict();
  const current = revision(data, version);
  if (
    input.revision !== current ||
    version.approvedAt ||
    version.status === "approved"
  )
    throw new SaveConflict();
  const spreads = data.spreads.filter((s) => s.albumVersionId === version.id);
  if (!spreads.length || spreads.some((s) => s.sourcePage))
    throw new Error("Use exported images for approval.");
  if (input.decision === "approved" && !input.confirmed)
    throw new Error("Confirm approval first.");
  if (input.decision === "changes_requested" && !input.message?.trim())
    throw new Error("Enter a change request.");
  const notes = openNotes(data, version.id);
  if (
    input.decision === "approved" &&
    (spreads.some((s) => !input.reviewed?.includes(s.id)) ||
      notes.digest !== (input.acceptedDigest || ""))
  )
    throw new SaveConflict();
  if (input.decision === "approved")
    for (const c of data.comments)
      if (notes.ids.includes(c.id)) c.resolvedAt = nowIso();
  const approval: Approval = {
    spreadCount: spreads.length,
    acceptedNotes: input.decision === "approved" ? notes.ids : undefined,
    revision: current,
    linkId: shareLink.id,
    id: createId("approval"),
    albumVersionId: version.id,
    clientName: input.clientName,
    clientEmail: input.clientEmail,
    decision: input.decision,
    message: input.message || "",
    ipHash: input.ipHash,
    createdAt: nowIso(),
  };

  version.status =
    input.decision === "approved" ? "approved" : "changes_requested";
  version.approvedAt =
    input.decision === "approved" ? approval.createdAt : undefined;
  data.approvals.push(approval);

  const studio = projectStudio(data, project);
  const owner = data.users.find((user) => user.id === studio.ownerUserId);
  data.emailEvents.push({
    id: createId("email"),
    studioId: studio.id,
    projectId: project.id,
    to: owner?.email || "studio@example.com",
    subject:
      input.decision === "approved"
        ? `${project.title} was approved`
        : `${project.title} needs changes`,
    type: "approval",
    createdAt: nowIso(),
  });

  await writeData(data);
  await notifyOwner(
    owner,
    project.id,
    input.decision === "approved"
      ? "Album approved"
      : "Album changes requested",
  );
  return approval;
}

export async function replyAsStudio(
  userId: string,
  projectId: string,
  commentId: string,
  body: string,
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  const comment = data.comments.find((c) => c.id === commentId);
  const version = data.albumVersions.find(
    (v) => v.projectId === project.id && v.id === comment?.albumVersionId,
  );
  if (
    !comment ||
    !version ||
    comment.resolvedAt ||
    project.status !== "active" ||
    body.trim().length < 2 ||
    body.length > 1200
  )
    throw new SaveConflict();
  assertEditable(version);
  (comment.replies ??= []).push({
    id: createId("reply"),
    authorName: projectStudio(data, project).name,
    role: "studio",
    body: body.trim(),
    createdAt: nowIso(),
  });
  await writeData(data);
}

export async function resolveComment(
  userId: string,
  projectId: string,
  commentId: string,
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  const projectVersionIds = data.albumVersions
    .filter((version) => version.projectId === project.id)
    .map((version) => version.id);
  const comment = data.comments.find(
    (item) =>
      item.id === commentId && projectVersionIds.includes(item.albumVersionId),
  );

  if (!comment) {
    throw new Error("Comment not found.");
  }

  comment.resolvedAt = nowIso();
  await writeData(data);
  return comment;
}

export async function exportProjectCommentsCsv(
  userId: string,
  projectId: string,
) {
  const data = await readData(userId);
  const project = assertProjectAccess(data, userId, projectId);
  const versions = data.albumVersions.filter(
    (version) => version.projectId === project.id,
  );
  const versionIds = versions.map((version) => version.id);
  const rows = data.comments
    .filter((comment) => versionIds.includes(comment.albumVersionId))
    .map((comment) => {
      const version = versions.find(
        (item) => item.id === comment.albumVersionId,
      );
      const spread = data.spreads.find((item) => item.id === comment.spreadId);
      return [
        version?.versionNumber || "",
        spread?.filename || "",
        comment.authorName,
        comment.authorEmail,
        comment.body,
        comment.resolvedAt ? "resolved" : "open",
        comment.createdAt,
      ];
    });

  const escape = (value: unknown) =>
    `"${String(value)
      .replace(/^(\s*[=+@-])/, "'$1")
      .replaceAll('"', '""')
      .replaceAll("\n", " ")}"`;

  return [
    [
      "version",
      "spread",
      "author_name",
      "author_email",
      "body",
      "status",
      "created_at",
    ],
    ...rows,
  ]
    .map((row) => row.map(escape).join(","))
    .join("\n");
}

export async function setSubscriptionPlanForStudio(input: {
  checkoutNonce?: string;
  studioId: string;
  plan: SubscriptionPlan;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  status?: "trialing" | "active" | "past_due" | "canceled" | "incomplete";
  currentPeriodEnd?: string;
}) {
  const data = await readData(ownerFromStudio(input.studioId));
  const subscription = data.subscriptions.find(
    (item) => item.studioId === input.studioId,
  );

  if (subscription) {
    if (
      subscription.stripeSubscriptionId &&
      subscription.stripeSubscriptionId !== input.stripeSubscriptionId &&
      (subscription.status !== "canceled" || input.status === "canceled")
    )
      return;
    if (
      subscription.stripeSubscriptionId === input.stripeSubscriptionId &&
      subscription.stripeCustomerId &&
      input.stripeCustomerId !== subscription.stripeCustomerId
    )
      throw new Error("Billing customer mismatch");
    if (
      subscription.stripeSubscriptionId === input.stripeSubscriptionId &&
      subscription.status === "canceled"
    )
      return;
    if (
      input.checkoutNonce &&
      input.stripeSubscriptionId !== subscription.stripeSubscriptionId &&
      subscription.pendingCheckout?.nonce !== input.checkoutNonce
    )
      return;
    delete subscription.pendingCheckout;
    subscription.plan = input.plan;
    subscription.status = input.status || "active";
    subscription.stripeCustomerId =
      input.stripeCustomerId || subscription.stripeCustomerId;
    subscription.stripeSubscriptionId =
      input.stripeSubscriptionId || subscription.stripeSubscriptionId;
    subscription.currentPeriodEnd =
      input.currentPeriodEnd || subscription.currentPeriodEnd;
  } else {
    data.subscriptions.push({
      id: createId("sub"),
      studioId: input.studioId,
      plan: input.plan,
      status: input.status || "active",
      stripeCustomerId: input.stripeCustomerId,
      stripeSubscriptionId: input.stripeSubscriptionId,
      currentPeriodEnd: input.currentPeriodEnd,
      createdAt: nowIso(),
    });
  }

  await writeData(data);
}
