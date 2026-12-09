import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  getDocs,
  getDoc,
  serverTimestamp,
  arrayUnion,
  increment,
  Timestamp,
  query,
  where,
  orderBy,
  limit,
  setLogLevel
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  UserDocument,
  DailyAnalyticsDocument,
  AdminAnalyticsDocument,
  DeviceType,
  UserStatus,
  AppType,
  ReferralGroup,
  AuthProvider,
  VideoDocument,
  TelemetryEventDocument,
} from '../types';
import { getFormattedDate } from './utils';

// Set Firestore log level to silent to handle connection notices quietly
setLogLevel('silent');

// Initialize Firebase App
const app = initializeApp(firebaseConfig);
export { app };

// Default Firestore database instance (project: favmonet-db)
export const db = getFirestore(app);

// Collection References
export const CREATORS_COLLECTION = 'creators';

// Collection References
export const USERS_COLLECTION = 'users';
export const EVENTS_COLLECTION = 'events';
export const DAILY_ANALYTICS_COLLECTION = 'daily_analytics';
export const ADMIN_ANALYTICS_COLLECTION = 'admin_analytics';
export const VIDEOS_COLLECTION = 'videos';
export const APP_STATS_DOC = 'app_stats';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
    },
    operationType,
    path,
  };
  console.warn('Firestore Notice: ', errInfo.error);
}

/**
 * Subscribe in real-time to all users in Firestore
 * NOTE (Admin rebuild 2026-09-25): auto-seed of demo users/analytics REMOVED.
 * Fake seed data was polluting prod dashboards. This is now a pure listener.
 */
export function subscribeToUsers(
  onData: (users: UserDocument[]) => void,
  onError?: (err: Error) => void
) {
  const usersRef = collection(db, USERS_COLLECTION);
  return onSnapshot(
    usersRef,
    (snapshot) => {
      const users: UserDocument[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          userId: data.userId || docSnap.id,
          country: data.country || 'GH',
          deviceType: (data.deviceType as DeviceType) || 'Mobile',
          trafficSource: data.trafficSource || 'Direct',
          status: (data.status as UserStatus) || 'Offline',
          totalDurationSeconds: typeof data.totalDurationSeconds === 'number' ? data.totalDurationSeconds : 0,
          lastActive: data.lastActive || new Date(),
          firstSeen: data.firstSeen || new Date(),
          currentPage: data.currentPage || '/',
          notificationsSubscribed: typeof data.notificationsSubscribed === 'boolean' ? data.notificationsSubscribed : true,
          totalDownloads: typeof data.totalDownloads === 'number' ? data.totalDownloads : 0,
          appType: (data.appType as AppType) || (data.isPWA === true ? 'PWA' : 'Browser'),
          isPWA: typeof data.isPWA === 'boolean' ? data.isPWA : data.appType === 'PWA',
          referralGroup: (data.referralGroup as ReferralGroup) || 'Direct',
          referrerHost: data.referrerHost || data.referrer_host || '',
          utmSource: data.utmSource || data.utm_source || '',
          utmMedium: data.utmMedium || data.utm_medium || '',
          utmCampaign: data.utmCampaign || data.utm_campaign || '',
          landingPage: data.landingPage || data.landing_page || data.currentPage || '/',
          countrySource: data.countrySource || 'manual',
          videosWatched: typeof data.videosWatched === 'number' ? data.videosWatched : 0,
          totalSaves: typeof data.totalSaves === 'number' ? data.totalSaves : 0,
          authProvider: (data.authProvider as AuthProvider) || 'guest',
        };
      });
      onData(users);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, USERS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe in real-time to daily analytics for a given date ("YYYY-MM-DD")
 */
export function subscribeToDailyAnalytics(
  dateStr: string,
  onData: (analytics: DailyAnalyticsDocument | null) => void,
  onError?: (err: Error) => void
) {
  const docRef = doc(db, DAILY_ANALYTICS_COLLECTION, dateStr);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        onData({
          id: snapshot.id,
          date: data.date || snapshot.id,
          uniqueVisitors: Array.isArray(data.uniqueVisitors) ? data.uniqueVisitors : [],
          pageViews: typeof data.pageViews === 'number' ? data.pageViews : 0,
          appInstalls: typeof data.appInstalls === 'number' ? data.appInstalls : 0,
          hourlyTraffic: data.hourlyTraffic || {},
          trafficSources: data.trafficSources || {},
          deviceTypes: data.deviceTypes || {},
          countries: data.countries || {},
        });
      } else {
        onData(null);
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `${DAILY_ANALYTICS_COLLECTION}/${dateStr}`);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe to all daily analytics documents (historical view)
 */
export function subscribeToAllDailyAnalytics(
  onData: (analyticsList: DailyAnalyticsDocument[]) => void,
  onError?: (err: Error) => void
) {
  const collRef = collection(db, DAILY_ANALYTICS_COLLECTION);
  return onSnapshot(
    collRef,
    (snapshot) => {
      const list: DailyAnalyticsDocument[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          date: data.date || docSnap.id,
          uniqueVisitors: Array.isArray(data.uniqueVisitors) ? data.uniqueVisitors : [],
          pageViews: typeof data.pageViews === 'number' ? data.pageViews : 0,
          appInstalls: typeof data.appInstalls === 'number' ? data.appInstalls : 0,
          hourlyTraffic: data.hourlyTraffic || {},
          trafficSources: data.trafficSources || {},
          deviceTypes: data.deviceTypes || {},
          countries: data.countries || {},
        };
      });
      // Sort descending by date YYYY-MM-DD
      list.sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, DAILY_ANALYTICS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe in real-time to all videos in Firestore
 */
export function subscribeToVideos(
  onData: (videos: VideoDocument[]) => void,
  onError?: (err: Error) => void
) {
  const videosRef = collection(db, VIDEOS_COLLECTION);
  return onSnapshot(
    videosRef,
    (snapshot) => {
      const items: VideoDocument[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          page_url: data.page_url || data.source_webpage || '',
          source_webpage: data.source_webpage || data.page_url || '',
          direct_url: data.direct_url || '',
          is_active: typeof data.is_active === 'boolean' ? data.is_active : true,
          created_at: data.created_at || new Date(),
          views: typeof data.views === 'number' ? data.views : 0,
          likes: typeof data.likes === 'number' ? data.likes : 0,
          creatorId: data.creatorId || undefined,
          category: data.category || undefined,
          caption: data.caption || undefined,
          hashtags: Array.isArray(data.hashtags) ? data.hashtags : undefined,
          // Populated by the transcodeVideo Cloud Function; undefined on
          // legacy docs or ones not yet picked up by the pipeline.
          status: data.status || undefined,
          status_error: data.status_error || undefined,
          hls_url: data.hls_url || undefined,
          poster_url: data.poster_url || undefined,
        };
      });
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, VIDEOS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Save or update a video document in Firestore.
 * Uses merge:true and NEVER touches engagement/pipeline fields
 * (likes, views increments, hls_url, poster_url, status) so Admin edits
 * can't wipe public-site data (Session B contract).
 */
export async function saveVideoDoc(videoData: Omit<VideoDocument, 'id'> & { id?: string }): Promise<string> {
  try {
    const isUpdate = !!videoData.id;
    const docRef = isUpdate
      ? doc(db, VIDEOS_COLLECTION, videoData.id!)
      : doc(collection(db, VIDEOS_COLLECTION));

    const sourceWebpage = videoData.source_webpage || videoData.page_url || '';

    const payload: Record<string, any> = {
      direct_url: videoData.direct_url || '',
      source_webpage: sourceWebpage,
      page_url: sourceWebpage,
      is_active: typeof videoData.is_active === 'boolean' ? videoData.is_active : true,
    };

    // views/created_at are lifetime counters owned by the public site — only
    // written when explicitly provided (create path), never defaulted, so an
    // Admin edit can never reset views to 0 or bump the creation date.
    if (typeof videoData.views === 'number') payload.views = videoData.views;
    if (videoData.created_at) payload.created_at = videoData.created_at;
    else if (!isUpdate) payload.created_at = serverTimestamp();

    // Beta ownership/grouping â€” only written when provided, never wiped.
    if (videoData.creatorId) payload.creatorId = videoData.creatorId;
    if (videoData.category) payload.category = videoData.category;
    // Beta SEO â€” caption string + hashtags array, merge-safe.
    if (typeof videoData.caption === 'string' && videoData.caption) payload.caption = videoData.caption;
    if (Array.isArray(videoData.hashtags) && videoData.hashtags.length > 0) payload.hashtags = videoData.hashtags;

    await setDoc(docRef, payload, { merge: true });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, VIDEOS_COLLECTION);
    throw err;
  }
}

/**
 * Set (or clear with null) a video's creator linkage. Null keeps the video
 * playable as Unlinked instead of dangling on a deleted creator.
 */
export async function updateVideoCreator(videoId: string, creatorId: string | null): Promise<void> {
  if (!videoId) return;
  try {
    const docRef = doc(db, VIDEOS_COLLECTION, videoId);
    await updateDoc(docRef, { creatorId });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${VIDEOS_COLLECTION}/${videoId}`);
    throw err;
  }
}

/**
 * Set a video's group label. Merge-safe single field — never touches views,
 * likes, captions or linkage. Used by the legacy review queue backfill.
 */
export async function updateVideoCategory(videoId: string, category: 'girls'): Promise<void> {
  if (!videoId) return;
  try {
    const docRef = doc(db, VIDEOS_COLLECTION, videoId);
    await updateDoc(docRef, { category });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${VIDEOS_COLLECTION}/${videoId}`);
    throw err;
  }
}

/**
 * Delete a video from Firestore
 */
export async function deleteVideoDoc(id: string): Promise<void> {
  try {
    const docRef = doc(db, VIDEOS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${VIDEOS_COLLECTION}/${id}`);
    throw err;
  }
}

/**
 * Delete multiple videos from Firestore in a single write batch.
 */
export async function deleteVideoDocs(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const batch = writeBatch(db);
    for (const id of ids) {
      batch.delete(doc(db, VIDEOS_COLLECTION, id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${VIDEOS_COLLECTION}/bulk(${ids.length})`);
    throw err;
  }
}

/**
 * Toggle video is_active status
 */
export async function toggleVideoStatus(id: string, currentIsActive: boolean): Promise<void> {
  try {
    const docRef = doc(db, VIDEOS_COLLECTION, id);
    await updateDoc(docRef, { is_active: !currentIsActive });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${VIDEOS_COLLECTION}/${id}`);
    throw err;
  }
}

/**
 * Atomic like increment on videos/{id}.likes (public site writes this too).
 */
export async function incrementVideoLikes(videoId: string): Promise<void> {
  if (!videoId) return;
  try {
    const ref = doc(db, VIDEOS_COLLECTION, videoId);
    await updateDoc(ref, { likes: increment(1) });
  } catch (err) {
    console.warn('Error incrementing video likes:', videoId, err);
  }
}

/**
 * Perform atomic increment (FieldValue.increment(1)) on the views field
 * inside the specific videos document in Firestore.
 */
export async function incrementVideoViews(videoIdOrUrl: string): Promise<void> {
  if (!videoIdOrUrl) return;
  try {
    // 1. Check if videoIdOrUrl matches a document ID directly
    const directRef = doc(db, VIDEOS_COLLECTION, videoIdOrUrl);
    const directSnap = await getDoc(directRef);
    if (directSnap.exists()) {
      await updateDoc(directRef, { views: increment(1) });
      return;
    }

    // 2. Search for matching direct_url or page_url
    const videosRef = collection(db, VIDEOS_COLLECTION);
    const qDirect = query(videosRef, where('direct_url', '==', videoIdOrUrl));
    const directQuerySnap = await getDocs(qDirect);
    if (!directQuerySnap.empty) {
      const matchDoc = directQuerySnap.docs[0];
      await updateDoc(doc(db, VIDEOS_COLLECTION, matchDoc.id), { views: increment(1) });
      return;
    }

    const qPage = query(videosRef, where('page_url', '==', videoIdOrUrl));
    const pageQuerySnap = await getDocs(qPage);
    if (!pageQuerySnap.empty) {
      const matchDoc = pageQuerySnap.docs[0];
      await updateDoc(doc(db, VIDEOS_COLLECTION, matchDoc.id), { views: increment(1) });
      return;
    }

    // 3. No matching video: do nothing. (Previously this created a stub doc
    // with is_active:true, which resurrected deleted videos.)
  } catch (err) {
    console.warn('Error incrementing video views:', videoIdOrUrl, err);
  }
}

/**
 * Check if video data is real (has a playable URL).
 * Stub docs (created by old code on views of deleted videos) have no
 * direct_url or hls_url and are hidden from lists and totals.
 */
function isRealVideoData(data: Record<string, any>): boolean {
  return !!(data.direct_url || data.hls_url);
}

/**
 * Subscribe in real-time to all videos in Firestore
 * Only returns real videos (has direct_url or hls_url), excluding stub docs.
 */

/**
 * Fetches an active video stream directly and increments its view by 1
 */
export async function fetchNextVideoAndTrackView(excludeIds: string[] = []): Promise<VideoDocument | null> {
  try {
    const videosRef = collection(db, VIDEOS_COLLECTION);
    const q = query(videosRef, where('is_active', '==', true));
    const snap = await getDocs(q);
    if (snap.empty) return null;

    let eligible = snap.docs.filter((d) => !excludeIds.includes(d.id));
    if (eligible.length === 0) eligible = snap.docs;

    const chosenDoc = eligible[Math.floor(Math.random() * eligible.length)];
    const chosenId = chosenDoc.id;
    const docData = chosenDoc.data();

    // Does NOT count a view (fetching is not watching; the public site counts
    // * views after real playback). Return raw doc data without incrementing views.
    return {
      id: chosenId,
      page_url: docData.page_url || docData.source_webpage || '',
      source_webpage: docData.source_webpage || docData.page_url || '',
      direct_url: docData.direct_url || '',
      views: typeof docData.views === 'number' ? docData.views : 0,
      likes: typeof docData.likes === 'number' ? docData.likes : 0,
      creatorId: docData.creatorId || undefined,
      category: docData.category || undefined,
      caption: docData.caption || undefined,
      hashtags: Array.isArray(docData.hashtags) ? docData.hashtags : undefined,
      is_active: docData.is_active ?? true,
      created_at: docData.created_at || new Date(),
      status: docData.status || undefined,
      status_error: docData.status_error || undefined,
      hls_url: docData.hls_url || undefined,
      poster_url: docData.poster_url || undefined,
    };
  } catch (err) {
    console.error('Error in fetchNextVideoAndTrackView:', err);
    return null;
  }
}

/**
 * Real-time listener for Total Views calculated by summing the 'views' field
 * across all documents in the 'videos' collection.
 */
export function subscribeToTotalViews(
  onData: (totalViews: number) => void,
  onError?: (err: Error) => void
) {
  const videosRef = collection(db, VIDEOS_COLLECTION);
  return onSnapshot(
    videosRef,
    (snapshot) => {
      let totalViews = 0;
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        totalViews += typeof data.views === 'number' ? data.views : Number(data.views) || 0;
      });
      onData(totalViews);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, VIDEOS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Number of video_view events in a local-date range ("YYYY-MM-DD", '' = open
 * side). Server-side aggregation: costs ~1 read per 1,000 matching events, no
 * documents are downloaded. Uses the existing events(event_type,timestamp) composite
 * index. This is the true "views in range" (the videos.views sum is lifetime
 * and cannot be filtered by date).
 */
export async function countViewEvents(startDate: string, endDate: string): Promise<number> {
  const clauses: QueryConstraint[] = [where('event_type', '==', 'video_view')];
  if (startDate) clauses.push(where('timestamp', '>=', new Date(`${startDate}T00:00:00`)));
  if (endDate) clauses.push(where('timestamp', '<=', new Date(`${endDate}T23:59:59.999`)));
  const snap = await getCountFromServer(query(collection(db, EVENTS_COLLECTION), ...clauses));
  return snap.data().count;
}

/**
 * Real-time listener for Views (24H) querying the 'events' collection for 'video_view' entries
 * generated within the last 24 hours.
 * Includes fallback checking for `createdAt` (ISO string) if `timestamp` (ServerTimestamp)
 * evaluates as null during immediate local writes.
 */
export function subscribeTo24hVideoViews(
  onData: (views24h: number) => void,
  onError?: (err: Error) => void
) {
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const eventsRef = collection(db, EVENTS_COLLECTION);
  const q = query(
    eventsRef,
    where('event_type', '==', 'video_view'),
    where('timestamp', '>=', twentyFourHoursAgo)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      let views24h = 0;
      const cutoffTime = Date.now() - 24 * 60 * 60 * 1000;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        let tsMillis: number | null = null;

        if (data.timestamp) {
          if (typeof data.timestamp.toMillis === 'function') {
            tsMillis = data.timestamp.toMillis();
          } else if (data.timestamp instanceof Date) {
            tsMillis = data.timestamp.getTime();
          } else if (typeof data.timestamp === 'string' || typeof data.timestamp === 'number') {
            tsMillis = new Date(data.timestamp).getTime();
          }
        } else if (data.createdAt || data.created_at) {
          const raw = data.createdAt || data.created_at;
          tsMillis = typeof raw?.toMillis === 'function' ? raw.toMillis() : new Date(raw).getTime();
        } else {
          // If immediate local write where timestamp has not resolved from server, treat as current timestamp
          tsMillis = Date.now();
        }

        if (tsMillis !== null && !isNaN(tsMillis)) {
          if (tsMillis >= cutoffTime) {
            views24h++;
          }
        } else {
          views24h++;
        }
      });

      onData(views24h);
    },
    (err) => {
      console.warn('Notice: 24h video views composite query falling back to resilient listener:', err);
      // Fallback query by event_type with client-side 24h filtering
      const fallbackQuery = query(eventsRef, where('event_type', '==', 'video_view'));
      return onSnapshot(
        fallbackQuery,
        (fallbackSnap) => {
          let count = 0;
          const cutoff = Date.now() - 24 * 60 * 60 * 1000;
          fallbackSnap.forEach((docSnap) => {
            const data = docSnap.data();
            let tsMillis: number | null = null;
            if (data.timestamp) {
              if (typeof data.timestamp.toMillis === 'function') {
                tsMillis = data.timestamp.toMillis();
              } else if (data.timestamp instanceof Date) {
                tsMillis = data.timestamp.getTime();
              } else if (typeof data.timestamp === 'string' || typeof data.timestamp === 'number') {
                tsMillis = new Date(data.timestamp).getTime();
              }
            } else if (data.createdAt || data.created_at) {
              const raw = data.createdAt || data.created_at;
              tsMillis = typeof raw?.toMillis === 'function' ? raw.toMillis() : new Date(raw).getTime();
            } else {
              tsMillis = Date.now();
            }

            if (tsMillis !== null && !isNaN(tsMillis) && tsMillis >= cutoff) {
              count++;
            }
          });
          onData(count);
        },
        (fallbackErr) => {
          handleFirestoreError(fallbackErr, OperationType.LIST, EVENTS_COLLECTION);
          if (onError) onError(fallbackErr);
        }
      );
    }
  );
}

export function subscribeToAdminAnalytics(
  onData: (data: AdminAnalyticsDocument) => void,
  onError?: (err: Error) => void
) {
  const docRef = doc(db, ADMIN_ANALYTICS_COLLECTION, APP_STATS_DOC);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        onData({
          totalAppInstalls: typeof data.totalAppInstalls === 'number' ? data.totalAppInstalls : 0,
          totalGetAppClicks: typeof data.totalGetAppClicks === 'number' ? data.totalGetAppClicks : (data.totalAppInstalls || 0),
          totalUnmutes: typeof data.totalUnmutes === 'number' ? data.totalUnmutes : 0,
          totalHearts: typeof data.totalHearts === 'number' ? data.totalHearts : 0,
          totalProgressDrags: typeof data.totalProgressDrags === 'number' ? data.totalProgressDrags : 0,
        });
      } else {
        // Doc doesn't exist yet, seed initial 0
        setDoc(
          docRef,
          {
            totalAppInstalls: 0,
            totalGetAppClicks: 0,
            totalUnmutes: 0,
            totalHearts: 0,
            totalProgressDrags: 0,
          },
          { merge: true }
        ).catch((e) => console.warn('Init app_stats error:', e));
        onData({
          totalAppInstalls: 0,
          totalGetAppClicks: 0,
          totalUnmutes: 0,
          totalHearts: 0,
          totalProgressDrags: 0,
        });
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `${ADMIN_ANALYTICS_COLLECTION}/${APP_STATS_DOC}`);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe in real-time to all telemetry events from tracking.js in Firestore
 */
export function subscribeToEvents(
  onData: (events: TelemetryEventDocument[]) => void,
  onError?: (err: Error) => void
) {
  const eventsRef = collection(db, EVENTS_COLLECTION);
  return onSnapshot(
    eventsRef,
    (snapshot) => {
      const items: TelemetryEventDocument[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          event_type: data.event_type || 'page_view',
          userId: data.userId || 'ANONYMOUS',
          timestamp: data.timestamp || new Date(),
          user_agent: data.user_agent || '',
          device_type: (data.device_type as DeviceType) || 'Mobile',
          app_type: (data.app_type as AppType) || undefined,
          video_id: data.video_id || '',
          referrer: data.referrer || 'Direct',
          referral_group: (data.referral_group as ReferralGroup) || (data.referralGroup as ReferralGroup) || undefined,
          referrer_host: data.referrer_host || data.referrerHost || '',
          utm_source: data.utm_source || data.utmSource || '',
          utm_medium: data.utm_medium || data.utmMedium || '',
          utm_campaign: data.utm_campaign || data.utmCampaign || '',
          landing_page: data.landing_page || data.landingPage || '',
          country: data.country || 'GH',
          country_source: data.country_source || data.countrySource || '',
          details: data.details || '',
        };
      });
      // Client-side sort descending by timestamp for fast real-time ordering
      items.sort((a, b) => {
        const tA = a.timestamp?.toMillis ? a.timestamp.toMillis() : new Date(a.timestamp).getTime();
        const tB = b.timestamp?.toMillis ? b.timestamp.toMillis() : new Date(b.timestamp).getTime();
        return tB - tA;
      });
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, EVENTS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe to the N most recent telemetry events (capped query — avoids
 * reading the full events collection for live feeds).
 */
export function subscribeToRecentEvents(
  count: number,
  onData: (events: TelemetryEventDocument[]) => void,
  onError?: (err: Error) => void
) {
  const eventsRef = collection(db, EVENTS_COLLECTION);
  const q = query(eventsRef, orderBy('timestamp', 'desc'), limit(Math.max(1, Math.min(count, 100))));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: TelemetryEventDocument[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          event_type: data.event_type || 'page_view',
          userId: data.userId || 'ANONYMOUS',
          timestamp: data.timestamp || new Date(),
          user_agent: data.user_agent || '',
          device_type: (data.device_type as DeviceType) || 'Mobile',
          app_type: (data.app_type as AppType) || undefined,
          video_id: data.video_id || '',
          referrer: data.referrer || 'Direct',
          referral_group: (data.referral_group as ReferralGroup) || (data.referralGroup as ReferralGroup) || undefined,
          referrer_host: data.referrer_host || data.referrerHost || '',
          utm_source: data.utm_source || data.utmSource || '',
          utm_medium: data.utm_medium || data.utmMedium || '',
          utm_campaign: data.utm_campaign || data.utmCampaign || '',
          landing_page: data.landing_page || data.landingPage || '',
          country: data.country || 'GH',
          country_source: data.country_source || data.countrySource || '',
          details: data.details || '',
        };
      });
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, EVENTS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Subscribe to distinct visitor identities derived from video_view events.
 * This is the source of truth for "Unique visitors" now that public user
 * docs may lag (guest-only stubs) — events are always written by tracking.js.
 * Returns lightweight {userId, timestamp} pairs for client-side date-range
 * filtering + Set-based dedupe. Excludes ANONYMOUS.
 */
export function subscribeToEventVisitors(
  onData: (visitors: { userId: string; timestamp: any }[]) => void,
  onError?: (err: Error) => void
) {
  const eventsRef = collection(db, EVENTS_COLLECTION);
  const q = query(eventsRef, where('event_type', '==', 'video_view'));
  return onSnapshot(
    q,
    (snapshot) => {
      const visitors: { userId: string; timestamp: any }[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const uid = data.userId || '';
        if (!uid || uid === 'ANONYMOUS') return;
        visitors.push({
          userId: uid,
          timestamp: data.timestamp || data.createdAt || new Date(),
        });
      });
      onData(visitors);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, EVENTS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

export interface ReferrerEvent {
  userId: string;
  timestamp: any;
  referral_group: string;
  referrer_host: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  video_id: string;
  country: string;
  country_source: string;
}

function hostFromReferrer(ref: string): string {
  if (!ref || ref === 'Direct') return 'Direct';
  try {
    return new URL(ref).hostname.toLowerCase();
  } catch {
    return ref.slice(0, 120).toLowerCase();
  }
}

/**
 * Subscribe to lightweight video_view rows for advanced referrer analytics.
 * Single-field query (no composite index). Caller dedupes + date-filters.
 * Back-compat: old docs without referrer_host/UTM fall back to referrer parse.
 */
export function subscribeToReferrerEvents(
  onData: (rows: ReferrerEvent[]) => void,
  onError?: (err: Error) => void
) {
  const eventsRef = collection(db, EVENTS_COLLECTION);
  const q = query(eventsRef, where('event_type', '==', 'video_view'));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ReferrerEvent[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const host =
          (data.referrer_host as string) ||
          (data.referrerHost as string) ||
          hostFromReferrer(data.referrer || '');
        rows.push({
          userId: data.userId || 'ANONYMOUS',
          timestamp: data.timestamp || data.createdAt || new Date(),
          referral_group: (data.referral_group as string) || (data.referralGroup as string) || 'Direct',
          referrer_host: host || 'Direct',
          utm_source: (data.utm_source as string) || (data.utmSource as string) || '',
          utm_medium: (data.utm_medium as string) || (data.utmMedium as string) || '',
          utm_campaign: (data.utm_campaign as string) || (data.utmCampaign as string) || '',
          video_id: (data.video_id as string) || '',
          country: (data.country as string) || 'GH',
          country_source: (data.country_source as string) || (data.countrySource as string) || '',
        });
      });
      onData(rows);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, EVENTS_COLLECTION);
      if (onError) onError(err);
    }
  );
}

/**
 * Log a telemetry event coming from client scripts (tracking.js, script.js)
 */
export async function logTelemetryEvent(
  eventData: Omit<TelemetryEventDocument, 'id'>
): Promise<string> {
  const todayStr = getFormattedDate();
  const docRef = doc(collection(db, EVENTS_COLLECTION));
  const adminStatsRef = doc(db, ADMIN_ANALYTICS_COLLECTION, APP_STATS_DOC);
  const dailyAnalyticsRef = doc(db, DAILY_ANALYTICS_COLLECTION, todayStr);

  const payload: Record<string, any> = {
    event_type: eventData.event_type || 'page_view',
    userId: eventData.userId || 'ANONYMOUS',
    timestamp: eventData.timestamp || serverTimestamp(),
    user_agent: eventData.user_agent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
    device_type: eventData.device_type || 'Mobile',
    app_type: (eventData as any).app_type || undefined,
    video_id: eventData.video_id || '',
    referrer: eventData.referrer || (typeof document !== 'undefined' ? document.referrer : 'Direct'),
    referral_group: (eventData as any).referral_group || undefined,
    referrer_host: (eventData as any).referrer_host || '',
    utm_source: (eventData as any).utm_source || '',
    utm_medium: (eventData as any).utm_medium || '',
    utm_campaign: (eventData as any).utm_campaign || '',
    landing_page: (eventData as any).landing_page || '',
    country: eventData.country || 'GH',
    country_source: (eventData as any).country_source || '',
    details: eventData.details || '',
  };

  try {
    await setDoc(docRef, payload);

    const adminUpdates: Record<string, any> = {};
    const dailyUpdates: Record<string, any> = {};

    const type = eventData.event_type;
    if (type === 'get_app_click' || type === 'app_download_intent') {
      adminUpdates.totalGetAppClicks = increment(1);
      adminUpdates.totalAppInstalls = increment(1);
      dailyUpdates.getAppClicks = increment(1);
      dailyUpdates.appInstalls = increment(1);
    } else if (type === 'unmute_shake' || type === 'unmute') {
      adminUpdates.totalUnmutes = increment(1);
      dailyUpdates.unmuteShakes = increment(1);
    } else if (type === 'double_tap_heart' || type === 'heart') {
      adminUpdates.totalHearts = increment(1);
      dailyUpdates.doubleTapHearts = increment(1);
    } else if (type === 'progress_drag' || type === 'seek') {
      adminUpdates.totalProgressDrags = increment(1);
      dailyUpdates.progressDrags = increment(1);
    }

    // Only a video_view event counts as a view. Hearts, unmutes, seeks,
    // app-download clicks etc. carry a video_id too and must NOT add views.
    if (type === 'video_view') {
      let viewedId = eventData.video_id;
      if (!viewedId) {
        const match = eventData.details?.match(/(?:video_id|vid|stream):\s*([a-zA-Z0-9_\-]+)/i);
        viewedId = match && match[1] ? match[1] : '';
      }
      if (viewedId) await incrementVideoViews(viewedId);
    }

    if (Object.keys(adminUpdates).length > 0) {
      await setDoc(adminStatsRef, adminUpdates, { merge: true });
    }
    if (Object.keys(dailyUpdates).length > 0) {
      await setDoc(dailyAnalyticsRef, dailyUpdates, { merge: true });
    }

    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, EVENTS_COLLECTION);
    throw err;
  }
}

/**
 * Track an APK download by incrementing admin_analytics/app_stats (totalAppInstalls & totalGetAppClicks)
 * and daily_analytics/YYYY-MM-DD (appInstalls)
 */
export async function trackAppDownload(userId: string = 'ANONYMOUS', country: string = 'GH', deviceType: DeviceType = 'Mobile'): Promise<number> {
  try {
    await logTelemetryEvent({
      event_type: 'get_app_click',
      userId,
      timestamp: new Date(),
      device_type: deviceType,
      country,
      details: 'User clicked Get App / APK Download Trigger',
    });

    const adminStatsRef = doc(db, ADMIN_ANALYTICS_COLLECTION, APP_STATS_DOC);
    const snap = await getDoc(adminStatsRef);
    return snap.exists() ? (snap.data().totalAppInstalls || 0) : 0;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ADMIN_ANALYTICS_COLLECTION}/${APP_STATS_DOC}`);
    throw err;
  }
}

/**
 * Upsert or create a user in Firestore
 */
export async function saveUserDoc(user: Partial<UserDocument> & { userId: string }): Promise<void> {
  const docRef = doc(db, USERS_COLLECTION, user.userId);
  const userDoc: Record<string, any> = {
    userId: user.userId,
    country: user.country || 'GH',
    deviceType: user.deviceType || 'Mobile',
    trafficSource: user.trafficSource || 'Direct',
    status: user.status || 'Online',
    lastActive: user.lastActive ? user.lastActive : serverTimestamp(),
    firstSeen: user.firstSeen ? user.firstSeen : serverTimestamp(),
    currentPage: user.currentPage || '/',
  };
  // Counters are telemetry-owned: only written when explicitly provided so a
  // manual Admin save never injects placeholder values into the splits.
  if (typeof user.totalDurationSeconds === 'number') userDoc.totalDurationSeconds = user.totalDurationSeconds;
  // Merge-safe taxonomy fields — only written when explicitly provided so the
  // public-site tracker remains the source of truth for auto-detected values.
  if (user.appType) userDoc.appType = user.appType;
  if (typeof user.isPWA === 'boolean') userDoc.isPWA = user.isPWA;
  if (user.referralGroup) userDoc.referralGroup = user.referralGroup;
  if (user.countrySource) userDoc.countrySource = user.countrySource;
  if (typeof user.videosWatched === 'number') userDoc.videosWatched = user.videosWatched;
  if (typeof user.totalSaves === 'number') userDoc.totalSaves = user.totalSaves;
  if (typeof user.totalDownloads === 'number') userDoc.totalDownloads = user.totalDownloads;
  if (user.authProvider) userDoc.authProvider = user.authProvider;

  await setDoc(docRef, userDoc, { merge: true });
}

/**
 * Update user status ("Online" / "Offline")
 */
export async function toggleUserStatus(userId: string, newStatus: UserStatus): Promise<void> {
  const docRef = doc(db, USERS_COLLECTION, userId);
  await updateDoc(docRef, {
    status: newStatus,
    lastActive: serverTimestamp(),
  });
}

/**
 * Delete a user from Firestore
 */
export async function deleteUserDoc(userId: string): Promise<void> {
  const docRef = doc(db, USERS_COLLECTION, userId);
  await deleteDoc(docRef);
}

/**
 * Record a page hit / event in today's daily_analytics doc
 */
export async function logPageViewEvent(
  userId: string,
  country: string,
  deviceType: DeviceType,
  trafficSource: string,
  customHour?: number
): Promise<void> {
  const todayStr = getFormattedDate();
  const currentHourStr = (customHour !== undefined ? customHour : new Date().getHours()).toString();
  const docRef = doc(db, DAILY_ANALYTICS_COLLECTION, todayStr);

  const docSnap = await getDoc(docRef);

  if (!docSnap.exists()) {
    // Create new daily analytics document
    const initialHourly: Record<string, number> = {};
    for (let h = 0; h < 24; h++) initialHourly[h.toString()] = 0;
    initialHourly[currentHourStr] = 1;

    await setDoc(docRef, {
      date: todayStr,
      uniqueVisitors: [userId],
      pageViews: 1,
      hourlyTraffic: initialHourly,
      trafficSources: { [trafficSource]: 1 },
      deviceTypes: { [deviceType]: 1 },
      countries: { [country]: 1 },
    });
  } else {
    // Increment existing document fields
    const data = docSnap.data();
    const existingHourly = data.hourlyTraffic || {};
    const existingSources = data.trafficSources || {};
    const existingDevices = data.deviceTypes || {};
    const existingCountries = data.countries || {};

    existingHourly[currentHourStr] = (existingHourly[currentHourStr] || 0) + 1;
    existingSources[trafficSource] = (existingSources[trafficSource] || 0) + 1;
    existingDevices[deviceType] = (existingDevices[deviceType] || 0) + 1;
    existingCountries[country] = (existingCountries[country] || 0) + 1;

    await updateDoc(docRef, {
      pageViews: increment(1),
      uniqueVisitors: arrayUnion(userId),
      hourlyTraffic: existingHourly,
      trafficSources: existingSources,
      deviceTypes: existingDevices,
      countries: existingCountries,
    });
  }
}

/**
 * Seed initial realistic demo data if collection is empty
 * DISABLED (Admin rebuild 2026-09-25): never auto-run in prod.
 * Kept as a manual dev-only helper â€” call explicitly if you need fixtures.
 */
export async function seedDemoData(): Promise<{ userCount: number }> {
  console.warn('[seedDemoData] disabled in prod â€” no demo users/analytics will be written.');
  return { userCount: 0 };
  /* MANUAL-ONLY legacy body preserved below for local dev use:
  const sampleUsers: Array<Omit<UserDocument, 'id'>> = [
    {
      userId: 'GH2156790',
      country: 'GH',
      deviceType: 'Mobile',
      trafficSource: 'google.com',
      status: 'Online',
      totalDurationSeconds: 4462, // 01h 14m 22s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 36000000),
      currentPage: '/s/ghana-tech-trends',
    },
    {
      userId: 'US9021481',
      country: 'US',
      deviceType: 'Desktop',
      trafficSource: 'instagram.com',
      status: 'Online',
      totalDurationSeconds: 2715, // 00h 45m 15s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 18000000),
      currentPage: '/dashboard/campaigns',
    },
    {
      userId: 'GH7841029',
      country: 'GH',
      deviceType: 'Mobile',
      trafficSource: 'Direct',
      status: 'Online',
      totalDurationSeconds: 8940, // 02h 29m 00s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 50000000),
      currentPage: '/s/shortxx-pro',
    },
    {
      userId: 'GB4410822',
      country: 'GB',
      deviceType: 'Tablet',
      trafficSource: 'twitter.com',
      status: 'Online',
      totalDurationSeconds: 1530, // 00h 25m 30s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 7200000),
      currentPage: '/s/london-meetup',
    },
    {
      userId: 'NG2348910',
      country: 'NG',
      deviceType: 'Mobile',
      trafficSource: 'instagram.com',
      status: 'Online',
      totalDurationSeconds: 5820, // 01h 37m 00s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 12000000),
      currentPage: '/s/lagos-creators',
    },
    {
      userId: 'DE4912093',
      country: 'DE',
      deviceType: 'Desktop',
      trafficSource: 'google.com',
      status: 'Offline',
      totalDurationSeconds: 12450, // 03h 27m 30s
      lastActive: new Date(Date.now() - 14400000),
      firstSeen: new Date(Date.now() - 86400000),
      currentPage: '/pricing',
    },
    {
      userId: 'CA1029384',
      country: 'CA',
      deviceType: 'Desktop',
      trafficSource: 'facebook.com',
      status: 'Offline',
      totalDurationSeconds: 6120, // 01h 42m 00s
      lastActive: new Date(Date.now() - 3600000),
      firstSeen: new Date(Date.now() - 43200000),
      currentPage: '/blog/short-links-guide',
    },
    {
      userId: 'JP8190234',
      country: 'JP',
      deviceType: 'Mobile',
      trafficSource: 'youtube.com',
      status: 'Online',
      totalDurationSeconds: 3410, // 00h 56m 50s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 9000000),
      currentPage: '/s/tokyo-design',
    },
    {
      userId: 'GH3301928',
      country: 'GH',
      deviceType: 'Desktop',
      trafficSource: 'google.com',
      status: 'Offline',
      totalDurationSeconds: 780, // 00h 13m 00s
      lastActive: new Date(Date.now() - 1800000),
      firstSeen: new Date(Date.now() - 25000000),
      currentPage: '/docs/api',
    },
    {
      userId: 'FR3398120',
      country: 'FR',
      deviceType: 'Mobile',
      trafficSource: 'Direct',
      status: 'Offline',
      totalDurationSeconds: 3900, // 01h 05m 00s
      lastActive: new Date(Date.now() - 7200000),
      firstSeen: new Date(Date.now() - 50000000),
      currentPage: '/s/paris-fashion-week',
    },
    {
      userId: 'US8820194',
      country: 'US',
      deviceType: 'Tablet',
      trafficSource: 'google.com',
      status: 'Online',
      totalDurationSeconds: 11200, // 03h 06m 40s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 60000000),
      currentPage: '/analytics/realtime',
    },
    {
      userId: 'GH5581902',
      country: 'GH',
      deviceType: 'Mobile',
      trafficSource: 'instagram.com',
      status: 'Online',
      totalDurationSeconds: 1940, // 00h 32m 20s
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 4000000),
      currentPage: '/s/accra-events-2026',
    },
    {
      userId: 'IN9102834',
      country: 'IN',
      deviceType: 'Mobile',
      trafficSource: 'youtube.com',
      status: 'Offline',
      totalDurationSeconds: 4320,
      lastActive: new Date(Date.now() - 10800000),
      firstSeen: new Date(Date.now() - 36000000),
      currentPage: '/s/mumbai-code',
    },
    {
      userId: 'BR5591023',
      country: 'BR',
      deviceType: 'Mobile',
      trafficSource: 'twitter.com',
      status: 'Online',
      totalDurationSeconds: 2890,
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 8000000),
      currentPage: '/s/sao-paulo-tech',
    },
    {
      userId: 'US4419082',
      country: 'US',
      deviceType: 'Desktop',
      trafficSource: 'Direct',
      status: 'Online',
      totalDurationSeconds: 15420,
      lastActive: new Date(),
      firstSeen: new Date(Date.now() - 90000000),
      currentPage: '/s/dev-docs-v2',
    }
  ];

  // Save users into Firestore
  for (const user of sampleUsers) {
    await saveUserDoc(user);
  }

  // Generate realistic daily_analytics for today
  const todayStr = getFormattedDate();
  const hourlyTraffic: Record<string, number> = {};
  const currentHour = new Date().getHours();

  for (let h = 0; h < 24; h++) {
    if (h <= currentHour) {
      // Curve with peak around hours 10-16
      const base = h >= 9 && h <= 17 ? Math.floor(Math.random() * 45) + 35 : Math.floor(Math.random() * 18) + 5;
      hourlyTraffic[h.toString()] = base;
    } else {
      hourlyTraffic[h.toString()] = 0;
    }
  }

  const uniqueVisitorIds = sampleUsers.map((u) => u.userId);
  const totalPageViews = Object.values(hourlyTraffic).reduce((a, b) => a + b, 0);

  const docRef = doc(db, DAILY_ANALYTICS_COLLECTION, todayStr);
  await setDoc(docRef, {
    date: todayStr,
    uniqueVisitors: uniqueVisitorIds,
    pageViews: totalPageViews,
    hourlyTraffic,
    trafficSources: {
      'google.com': 328,
      'instagram.com': 214,
      'Direct': 185,
      'twitter.com': 142,
      'facebook.com': 98,
      'youtube.com': 65,
    },
    deviceTypes: {
      Mobile: 520,
      Desktop: 380,
      Tablet: 132,
    },
    countries: {
      GH: 380,
      US: 290,
      GB: 145,
      NG: 98,
      DE: 54,
      CA: 42,
      JP: 23,
    },
  });

  return { userCount: sampleUsers.length };
  */
}
