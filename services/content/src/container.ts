import { MongoContentRepository } from "./repositories/mongo/mongo-content.repository.js";
import { MongoSiteRepository } from "./repositories/mongo/mongo-site.repository.js";
import { MongoMediaRepository } from "./repositories/mongo/mongo-media.repository.js";
import { MongoAuditRepository } from "./repositories/mongo/mongo-audit.repository.js";
import { LocalMediaStorage } from "./repositories/local/local-media.storage.js";
import type { MediaRepository, MediaStorage } from "./domain/media.js";
import type { AuditRepository, ContentRepository, SiteRepository } from "./repositories/ports.js";
import { ContentService } from "./services/content.service.js";
import { MediaService } from "./services/media.service.js";
import { SiteService } from "./services/site.service.js";
import { AuditService } from "./services/audit.service.js";

export function createContainer(
    mediaStorageDirectory = ".data/media",
    auditRepository: AuditRepository = new MongoAuditRepository(),
    repository: ContentRepository = new MongoContentRepository(auditRepository),
    siteRepository: SiteRepository = new MongoSiteRepository(auditRepository),
    mediaRepository: MediaRepository = new MongoMediaRepository(auditRepository),
    mediaStorage: MediaStorage = new LocalMediaStorage(mediaStorageDirectory),
) {
    return {
        content: new ContentService(repository, siteRepository),
        sites: new SiteService(siteRepository),
        media: new MediaService(mediaRepository, mediaStorage, siteRepository),
        audit: new AuditService(auditRepository),
    };
}
