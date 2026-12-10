import { CosmosClient, type Container } from "@azure/cosmos";
import type { Expense } from "../types.ts";

export interface ExpenseFilter {
  month?: string; // YYYY-MM
  category?: string;
}

export interface ExpenseRepository {
  listByUser(userId: string, filter?: ExpenseFilter): Promise<Expense[]>;
  getById(userId: string, id: string): Promise<Expense | null>;
  create(expense: Expense): Promise<Expense>;
  update(expense: Expense): Promise<Expense>;
  delete(userId: string, id: string): Promise<void>;
}

export class CosmosExpenseRepository implements ExpenseRepository {
  private container: Container;

  constructor(endpoint: string, key: string, databaseId: string, containerId: string) {
    const client = new CosmosClient({ endpoint, key });
    this.container = client.database(databaseId).container(containerId);
  }

  async listByUser(userId: string, filter?: ExpenseFilter): Promise<Expense[]> {
    const conditions = ["c.userId = @userId"];
    const parameters: { name: string; value: string }[] = [
      { name: "@userId", value: userId },
    ];

    if (filter?.month) {
      conditions.push("STARTSWITH(c.date, @month)");
      parameters.push({ name: "@month", value: filter.month });
    }
    if (filter?.category) {
      conditions.push("c.category = @category");
      parameters.push({ name: "@category", value: filter.category });
    }

    const query = `SELECT * FROM c WHERE ${conditions.join(" AND ")}`;
    const { resources } = await this.container.items
      .query<Expense>({ query, parameters }, { partitionKey: userId })
      .fetchAll();

    return resources.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }

  async getById(userId: string, id: string): Promise<Expense | null> {
    try {
      const { resource } = await this.container.item(id, userId).read<Expense>();
      return resource ?? null;
    } catch (err: unknown) {
      if (typeof err === "object" && err !== null && "code" in err && err.code === 404) {
        return null;
      }
      throw err;
    }
  }

  async create(expense: Expense): Promise<Expense> {
    const { resource } = await this.container.items.create<Expense>(expense);
    return resource ?? expense;
  }

  async update(expense: Expense): Promise<Expense> {
    const { resource } = await this.container
      .item(expense.id, expense.userId)
      .replace<Expense>(expense);
    return resource ?? expense;
  }

  async delete(userId: string, id: string): Promise<void> {
    try {
      await this.container.item(id, userId).delete();
    } catch (err: unknown) {
      if (typeof err === "object" && err !== null && "code" in err && err.code === 404) {
        return;
      }
      throw err;
    }
  }
}

export class InMemoryExpenseRepository implements ExpenseRepository {
  private items = new Map<string, Expense>();

  private key(userId: string, id: string): string {
    return `${userId}:${id}`;
  }

  async listByUser(userId: string, filter?: ExpenseFilter): Promise<Expense[]> {
    return [...this.items.values()]
      .filter((item) => item.userId === userId)
      .filter((item) => (!filter?.month ? true : item.date.startsWith(filter.month)))
      .filter((item) => (!filter?.category ? true : item.category === filter.category))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  async getById(userId: string, id: string): Promise<Expense | null> {
    return this.items.get(this.key(userId, id)) ?? null;
  }

  async create(expense: Expense): Promise<Expense> {
    this.items.set(this.key(expense.userId, expense.id), structuredClone(expense));
    return structuredClone(expense);
  }

  async update(expense: Expense): Promise<Expense> {
    this.items.set(this.key(expense.userId, expense.id), structuredClone(expense));
    return structuredClone(expense);
  }

  async delete(userId: string, id: string): Promise<void> {
    this.items.delete(this.key(userId, id));
  }
}
