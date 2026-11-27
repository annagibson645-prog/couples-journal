// 'demo' keeps sample data in this browser only; 'firebase' is the live journal.
// Keep 'demo' here: scripts/build-hosting.mjs switches the hosted copy to 'firebase'.
export const MODE = 'demo';

// Real mode (MODE 'firebase') shows these two on the sign-in screen; sample mode shows its own banner.
export const SHARED_DEVICE_NOTE = 'On a shared device, always sign out when you are done.';

export const PRIVACY_STATEMENT = "Your entries are stored on Google's servers (Firebase) and protected by your login. They are not end-to-end encrypted. The person who runs this journal can view them in the database console and can reset your password. No analytics, no trackers.";
