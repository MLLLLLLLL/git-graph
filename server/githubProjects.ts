import type {
  GhProjectBoard,
  GhProjectSummary,
  GhStatusOption,
} from "../src/typesGithub";
import { GitHubError, runGhApi, runGhGraphql } from "./githubCli";
import type { Environment } from "./executor";

interface RawProject {
  id: string;
  number: number;
  title: string;
}

interface ProjectPageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

interface RawProjectConnection {
  nodes: RawProject[];
  pageInfo: ProjectPageInfo;
}

const LIST_REPOSITORY_PROJECTS_QUERY = `
query($owner: String!, $repo: String!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    projectsV2(first: 20, after: $cursor) {
      nodes { id number title }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const LIST_OWNER_PROJECTS_QUERY = `
query($owner: String!, $repo: String!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    owner {
      ... on Organization {
        projectsV2(first: 20, after: $cursor) {
          nodes { id number title }
          pageInfo { hasNextPage endCursor }
        }
      }
      ... on User {
        projectsV2(first: 20, after: $cursor) {
          nodes { id number title }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
}`;

interface RepositoryProjectsResult {
  repository: { projectsV2: RawProjectConnection } | null;
}

interface OwnerProjectsResult {
  repository: {
    owner: { projectsV2?: RawProjectConnection } | null;
  } | null;
}

async function collectProjectPages(
  fetchPage: (cursor?: string) => Promise<RawProjectConnection | null>,
): Promise<RawProject[]> {
  const projects: RawProject[] = [];
  let cursor: string | undefined;
  for (;;) {
    const connection = await fetchPage(cursor);
    if (!connection) {
      return projects;
    }
    projects.push(...connection.nodes);
    if (!connection.pageInfo.hasNextPage) {
      return projects;
    }
    if (!connection.pageInfo.endCursor) {
      throw new GitHubError("GitHub 返回了无效的项目分页游标", 502);
    }
    cursor = connection.pageInfo.endCursor;
  }
}

/** 仓库自己的项目 + 所属用户/组织的项目，按 id 去重。 */
export async function listProjects(repo: string, env: Environment): Promise<GhProjectSummary[]> {
  const [owner, name] = repo.split("/");
  if (!owner || !name) {
    throw new GitHubError("仓库格式不正确", 400);
  }

  const repositoryProjects = await collectProjectPages(async (cursor) => {
    const data = await runGhGraphql<RepositoryProjectsResult>(
      env,
      LIST_REPOSITORY_PROJECTS_QUERY,
      { owner, repo: name, ...(cursor ? { cursor } : {}) },
    );
    if (!data.repository) {
      throw new GitHubError("仓库不存在或无权访问", 404);
    }
    return data.repository.projectsV2;
  });
  const ownerProjects = await collectProjectPages(async (cursor) => {
    const data = await runGhGraphql<OwnerProjectsResult>(env, LIST_OWNER_PROJECTS_QUERY, {
      owner,
      repo: name,
      ...(cursor ? { cursor } : {}),
    });
    if (!data.repository) {
      throw new GitHubError("仓库不存在或无权访问", 404);
    }
    return data.repository.owner?.projectsV2 ?? null;
  });

  const seen = new Set<string>();
  const projects: GhProjectSummary[] = [];
  for (const project of [...repositoryProjects, ...ownerProjects]) {
    if (seen.has(project.id)) {
      continue;
    }
    seen.add(project.id);
    projects.push({ id: project.id, number: project.number, title: project.title });
  }
  return projects;
}

interface RawField {
  id?: string;
  name?: string;
  options?: GhStatusOption[];
}

interface RawItemValue {
  optionId?: string | null;
  field?: { id?: string };
}

interface RawItem {
  id: string;
  content?: {
    number?: number;
    repository?: { nameWithOwner?: string } | null;
  } | null;
  fieldValues: { nodes: Array<RawItemValue | null> };
}

const BOARD_QUERY = `
query($id: ID!, $cursor: String) {
  node(id: $id) {
    ... on ProjectV2 {
      id
      title
      fields(first: 50) {
        nodes {
          ... on ProjectV2SingleSelectField { id name options { id name color } }
        }
      }
      items(first: 100, after: $cursor) {
        nodes {
          id
          content {
            ... on Issue {
              number
              repository { nameWithOwner }
            }
          }
          fieldValues(first: 20) {
            nodes {
              ... on ProjectV2ItemFieldSingleSelectValue {
                optionId
                field { ... on ProjectV2FieldCommon { id } }
              }
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

interface BoardResult {
  node: {
    id: string;
    title: string;
    fields: { nodes: Array<RawField | null> };
    items: { nodes: Array<RawItem | null>; pageInfo: ProjectPageInfo };
  } | null;
}

/** 取项目里第一个单选字段作为看板状态列，只保留当前仓库的 issue。 */
export async function getProjectBoard(
  env: Environment,
  projectId: string,
  repo: string,
): Promise<GhProjectBoard> {
  let board: GhProjectBoard | null = null;
  let cursor: string | undefined;

  for (;;) {
    const data = await runGhGraphql<BoardResult>(env, BOARD_QUERY, {
      id: projectId,
      ...(cursor ? { cursor } : {}),
    });
    const node = data.node;
    if (!node) {
      throw new GitHubError("项目不存在，或 token 缺少 read:project 权限", 404);
    }

    const field = node.fields.nodes.find(
      (item): item is { id: string; name: string; options: GhStatusOption[] } =>
        Boolean(item && typeof item.id === "string" && Array.isArray(item.options)),
    );
    if (!field) {
      throw new GitHubError("该项目没有单选字段，无法作为看板状态", 400);
    }
    if (!board) {
      board = {
        projectId: node.id,
        fieldId: field.id,
        fieldName: field.name,
        options: field.options,
        items: {},
      };
    } else if (board.fieldId !== field.id) {
      throw new GitHubError("项目状态字段在分页读取期间发生变化，请重试", 502);
    }

    for (const item of node.items.nodes) {
      if (!item) {
        continue;
      }
      const number = item.content?.number;
      const itemRepo = item.content?.repository?.nameWithOwner;
      if (typeof number !== "number" || itemRepo?.toLowerCase() !== repo.toLowerCase()) {
        continue;
      }
      const value = item.fieldValues.nodes.find(
        (entry) => entry && entry.field?.id === field.id,
      );
      board.items[number] = { itemId: item.id, optionId: value?.optionId ?? null };
    }

    if (!node.items.pageInfo.hasNextPage) {
      return board;
    }
    if (!node.items.pageInfo.endCursor) {
      throw new GitHubError("GitHub 返回了无效的项目条目分页游标", 502);
    }
    cursor = node.items.pageInfo.endCursor;
  }
}

const ADD_ITEM_MUTATION = `
mutation($projectId: ID!, $contentId: ID!) {
  addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
    item { id }
  }
}`;

const UPDATE_FIELD_MUTATION = `
mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
  updateProjectV2ItemFieldValue(input: {
    projectId: $projectId
    itemId: $itemId
    fieldId: $fieldId
    value: { singleSelectOptionId: $optionId }
  }) {
    projectV2Item { id }
  }
}`;

/**
 * 改 issue 在项目里的状态。issue 可能还没被加入项目，这时先加进去再设字段。
 */
export async function updateProjectIssueStatus(params: {
  repo: string;
  env: Environment;
  projectId: string;
  issueNumber: number;
  fieldId: string;
  optionId: string;
}): Promise<string> {
  const { repo, env, projectId, issueNumber, fieldId, optionId } = params;

  const board = await getProjectBoard(env, projectId, repo);
  let itemId = board.items[issueNumber]?.itemId;

  if (!itemId) {
    const issue = await runGhApi<{ node_id: string }>(env, [
      `repos/${repo}/issues/${issueNumber}`,
    ]);
    const added = await runGhGraphql<{ addProjectV2ItemById: { item: { id: string } } }>(
      env,
      ADD_ITEM_MUTATION,
      { projectId, contentId: issue.node_id },
    );
    itemId = added.addProjectV2ItemById.item.id;
  }

  await runGhGraphql<unknown>(env, UPDATE_FIELD_MUTATION, {
    projectId,
    itemId,
    fieldId,
    optionId,
  });

  return itemId;
}
