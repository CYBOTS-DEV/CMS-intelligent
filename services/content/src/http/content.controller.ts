import type { Request, RequestHandler } from "express";
import type { ContentService } from "../services/content.service.js";
import {
    contentIdSchema,
    createContentSchema,
    publishContentSchema,
    updateContentSchema,
} from "../domain/content.schemas.js";

const currentUser = (req: Request) => {
    if (!req.user) throw new Error("Content routes must follow requireAuth.");
    return req.user;
};

const contentId = (req: Request): string => contentIdSchema.parse(req.params.id);

export const createContentController = (service: ContentService) => ({
    list: (async (req, res) => {
        res.json({ contents: await service.list(currentUser(req)) });
    }) satisfies RequestHandler,

    create: (async (req, res) => {
        const input = createContentSchema.parse(req.body);
        const content = await service.create(input, currentUser(req));
        res.status(201).json({ content });
    }) satisfies RequestHandler,

    get: (async (req, res) => {
        res.json({ content: await service.get(contentId(req), currentUser(req)) });
    }) satisfies RequestHandler,

    revisions: (async (req, res) => {
        res.json({ revisions: await service.getRevisions(contentId(req), currentUser(req)) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
        const input = updateContentSchema.parse(req.body);
        const content = await service.update(contentId(req), input, currentUser(req));
        res.json({ content });
    }) satisfies RequestHandler,

    publish: (async (req, res) => {
        const { expectedVersion } = publishContentSchema.parse(req.body);
        const content = await service.publish(contentId(req), expectedVersion, currentUser(req));
        res.json({ content });
    }) satisfies RequestHandler,

    unpublish: (async (req, res) => {
        const content = await service.unpublish(contentId(req), currentUser(req));
        res.json({ content });
    }) satisfies RequestHandler,

    delete: (async (req, res) => {
        await service.delete(contentId(req), currentUser(req));
        res.status(204).end();
    }) satisfies RequestHandler,
});
