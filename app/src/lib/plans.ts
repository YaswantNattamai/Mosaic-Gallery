import { Platform } from "react-native";

/**
 * Google Play: digital purchases inside the Android app must go through Play Billing, and the app may
 * not point people to other ways to pay. So anything that will cost money (creating or upgrading to
 * Premium, changing storage, the ad-free add-on) is only offered on the website. Premium albums made
 * there still work fully in the Android app.
 */
export const canBuyHere = Platform.OS !== "android";

export const GB = 1024 * 1024 * 1024;
