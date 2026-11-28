import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { ContextService } from './service.js';

/**
 * Project-context module — transport only (O5). One service call per route, no
 * business logic, no filesystem, no SQL.
 *   GET /repos/:id/context            → SpecFile[] (metadata only; AC-1/AC-3/AC-4)
 *   GET /repos/:id/context/file?path= → { path, content } (guarded read; AC-7/AC-15)
 */

/** `?path=` names one document to read; the guard (service → adapter) vets it. */
const FileQuery = z.object({ path: z.string().min(1) });

export default async function contextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ContextService(app.container);

  app.get('/repos/:id/context', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const files = await service.list(workspaceId, req.params.id);
    if (files === undefined) throw new NotFoundError('Repo not found');
    return files;
  });

  app.get(
    '/repos/:id/context/file',
    { schema: { params: IdParams, querystring: FileQuery } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const content = await service.readOne(workspaceId, req.params.id, req.query.path);
      if (content === undefined) throw new NotFoundError('Repo not found');
      if (content === null) throw new NotFoundError('Document not found');
      return { path: req.query.path, content };
    },
  );
}
