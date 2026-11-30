import React from "react";
import { Redirect } from "expo-router";

// Keep existing help links working after the move to Review Console.
export default function LegacyProToolsHelp() {
  return <Redirect href="/pro-tools" />;
}
