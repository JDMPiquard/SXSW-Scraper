import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useLocation, Redirect } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Authenticate() {
  const { authenticateToken, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [hasAttempted, setHasAttempted] = useState(false);

  useEffect(() => {
    if (hasAttempted) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    const type = params.get("stytch_token_type") || "magic_links";

    if (!token) {
      setStatus("error");
      setErrorMessage("No authentication token found");
      setHasAttempted(true);
      return;
    }

    setHasAttempted(true);
    const authType = type === "oauth" ? "oauth" : undefined;

    authenticateToken(token, authType)
      .then(() => {
        setStatus("success");
        setTimeout(() => setLocation("/"), 1500);
      })
      .catch((err) => {
        setStatus("error");
        setErrorMessage(err.message || "Authentication failed");
      });
  }, [hasAttempted]);

  if (isAuthenticated && status !== "success" && status !== "loading") {
    return <Redirect to="/" />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 py-8">
          {status === "loading" && (
            <>
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <p className="text-lg font-medium" data-testid="text-authenticating">Signing you in...</p>
            </>
          )}
          {status === "success" && (
            <>
              <CheckCircle2 className="h-12 w-12 text-green-500" />
              <p className="text-lg font-medium" data-testid="text-auth-success">You're signed in</p>
              <p className="text-muted-foreground">Redirecting...</p>
            </>
          )}
          {status === "error" && (
            <>
              <XCircle className="h-12 w-12 text-destructive" />
              <p className="text-lg font-medium" data-testid="text-auth-error">Sign in failed</p>
              <p className="text-muted-foreground text-center">{errorMessage}</p>
              <Button onClick={() => setLocation("/login")} data-testid="button-try-again">
                Try again
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
