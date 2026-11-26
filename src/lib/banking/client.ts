import { apiRequest } from '~/lib/api'
import {
  connectionResponseSchema,
  connectionsResponseSchema,
  institutionsResponseSchema,
  parsedStatementSchema,
  type Connection,
  type Institution,
  type ParsedStatement,
} from './schema'
import { z } from 'zod'

// Calls to the (mock) aggregator and statement reader. After any change to
// connections, sync the vault so the new accounts' transactions get sealed.

export async function listInstitutions(): Promise<Institution[]> {
  return institutionsResponseSchema.parse(await apiRequest('/api/institutions')).institutions
}

export async function listConnections(): Promise<Connection[]> {
  return connectionsResponseSchema.parse(await apiRequest('/api/connections')).connections
}

/** Ask a bank for read-only access; the customer approves it on the bank's side next. */
export async function startConnection(institutionId: string): Promise<Connection> {
  const body = await apiRequest('/api/connections', { method: 'POST', body: JSON.stringify({ institutionId }) })
  return connectionResponseSchema.parse(body).connection
}

/** In a live integration the bank redirects back after approval; here the approval is simulated. */
export async function approveConnection(id: string): Promise<Connection> {
  const body = await apiRequest(`/api/connections/${encodeURIComponent(id)}/approve`, { method: 'POST' })
  return connectionResponseSchema.parse(body).connection
}

export async function linkAccounts(id: string, linkedAccountIds: string[]): Promise<Connection> {
  const body = await apiRequest(`/api/connections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ linkedAccountIds }),
  })
  return connectionResponseSchema.parse(body).connection
}

export async function renewConnection(id: string): Promise<Connection> {
  const body = await apiRequest(`/api/connections/${encodeURIComponent(id)}/renew`, { method: 'POST' })
  return connectionResponseSchema.parse(body).connection
}

export async function removeConnection(id: string): Promise<void> {
  await apiRequest(`/api/connections/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** Send a statement file to be read. Nothing is stored until the customer reviews and imports it. */
export async function readStatement(file: File): Promise<ParsedStatement> {
  const body = new FormData()
  body.append('file', file)
  const response = await apiRequest('/api/statements', { method: 'POST', body })
  return z.object({ statement: parsedStatementSchema }).parse(response).statement
}
