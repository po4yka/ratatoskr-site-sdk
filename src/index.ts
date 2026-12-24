// The public entry point of `@po4yka/ratatoskr-site-sdk`: the contract types of a release, a page and a
// site manifest, from the generated TypeScript of the pinned contracts (`src/contracts/`), and the
// typed client of the Content Delivery API (`src/client.ts`), and the owner mode of a site
// (`src/owner/`). The contract files declare their shared names (`SiteId`, `Slug`, ...) each, so
// the names are listed.
export type {
  DigestHex,
  MediaType,
  NavigationEntry,
  PageTitle,
  PublicationId,
  Release,
  ReleaseAsset,
  ReleasePage,
  SiteId,
  Slug,
} from './contracts/sites/release.v1.js';
export type {
  Anchor,
  AssetRef,
  CalloutFold,
  CalloutKind,
  EmbedTarget,
  ImageUrl,
  LinkUrl,
  Page,
  PageNode,
  PageRoot,
  PageRootType,
  TableAlign,
} from './contracts/sites/page.v1.js';
export type { Hostname, SiteCapability, SiteManifest } from './contracts/sites/site-manifest.v1.js';
export { createContentClient, DeliveryError } from './client.js';
export type {
  ContentClient,
  ContentClientOptions,
  DeliveryAnswer,
  DeliveryPage,
  DeliveryRelease,
  ErrorEnvelope,
  HeadAnswer,
  ReadOptions,
  SearchQuery,
  SearchResult,
  SearchResults,
} from './client.js';
export { beginSignIn, completeSignIn, isSitePath, verifierStorageKey } from './owner/sign-in.js';
export type {
  SignInCallback,
  SignInStart,
  SignInWindow,
  SiteSessionOpened,
} from './owner/sign-in.js';
export { SiteApiError } from './owner/request.js';
export type {
  DraftNotice,
  EditCompletedNotice,
  EditConflictedNotice,
  NotesConflictId,
  OperationId,
  ReleaseNotice,
  SiteEvent,
  SourceRef,
  WireTimestamp,
} from './contracts/sites/site-event.v1.js';
export { openSiteEvents } from './live/events.js';
export type { SiteEvents, SiteEventsOptions, SiteNotice } from './live/events.js';
export { createOwnerClient, editOutcome, maxContentBytes } from './owner/edit.js';
export type {
  BlobRef,
  EditOutcome,
  EditRequest,
  OwnerClient,
  OwnerClientOptions,
  SiteBlobUploaded,
  SiteConflict,
  SiteConflictTexts,
  SiteDraft,
  SiteEditAccepted,
  SiteEditRequest,
  SiteMergeProposal,
} from './owner/edit.js';
