import { Href, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { Field } from "../components/Field";
import { LogoMark } from "../components/Logo";
import { Button, IconButton, Screen, TopBar, Txt, Wrap } from "../components/ui";
import { useAuth } from "../lib/auth";
import { space } from "../theme/tokens";

export default function SignIn() {
  const { requestCode, verifyCode } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  // Only paths inside the app, never another site.
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setError("Enter a valid email address");
    setBusy(true); setError(null);
    try {
      await requestCode(e);
      setEmail(e); setCode(""); setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code");
    setBusy(true); setError(null);
    try {
      await verifyCode(email, value);
      if (safeNext) router.replace(safeNext as Href);
      else if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Wrap>
          <TopBar
            title=""
            left={<IconButton icon="arrow-back" label="Back" onPress={() => (step === "code" ? setStep("email") : router.canGoBack() ? router.back() : router.replace("/"))} />}
          />
        </Wrap>
        <ScrollView keyboardShouldPersistTaps="handled">
          <Wrap style={{ maxWidth: 440, paddingTop: space.xl, gap: space.lg }}>
            {step === "email" ? (
              <>
                <View style={{ gap: 6 }}>
                  <View style={{ marginBottom: space.md }}><LogoMark size={40} /></View>
                  <Txt v="title" style={{ fontSize: 26 }}>Sign in to Mosaic</Txt>
                  <Txt color="text2">We’ll email you a 6-digit code. No password needed.</Txt>
                </View>
                <Field
                  label="Email"
                  value={email}
                  onChangeText={(t) => { setEmail(t); setError(null); }}
                  placeholder="you@example.com"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={sendCode}
                  autoFocus
                  error={error}
                />
                <Button title="Send code" onPress={sendCode} loading={busy} block />
                <Txt v="small" color="text3" style={{ textAlign: "center" }}>
                  By continuing, you agree to our{" "}
                  <Txt v="small" color="accent" accessibilityRole="link" onPress={() => router.push("/terms")}>terms of use</Txt>
                  {" "}and{" "}
                  <Txt v="small" color="accent" accessibilityRole="link" onPress={() => router.push("/privacy")}>privacy policy</Txt>.
                  {" "}Sharing anything illegal, sexually explicit, hateful or abusive gets an account suspended.
                </Txt>
              </>
            ) : (
              <>
                <View style={{ gap: 6 }}>
                  <Txt v="title" style={{ fontSize: 26 }}>Check your email</Txt>
                  <Txt color="text2">Enter the code we sent to <Txt v="bodyStrong">{email}</Txt>.</Txt>
                </View>
                <Field
                  label="Code"
                  value={code}
                  onChangeText={(t) => {
                    const digits = t.replace(/\D/g, "").slice(0, 6);
                    setCode(digits); setError(null);
                    if (digits.length === 6) verify(digits);
                  }}
                  placeholder="000000"
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  error={error}
                  style={{ fontSize: 22, letterSpacing: 8 }}
                />
                <Button title="Sign in" onPress={() => verify()} loading={busy} block />
                <Button title="Send a new code" kind="text" small onPress={sendCode} disabled={busy} />
              </>
            )}
          </Wrap>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
