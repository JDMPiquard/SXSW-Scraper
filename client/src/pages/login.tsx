import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { getStytchClient } from "@/lib/stytch";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Mail, ArrowLeft, CheckCircle2 } from "lucide-react";
import { SiGoogle } from "react-icons/si";
import { useToast } from "@/hooks/use-toast";

export default function Login() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const { login } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);

  if (isAuthenticated) {
    setLocation("/");
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setIsSending(true);
    try {
      await login(email.trim());
      setSent(true);
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to send login link",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleGoogleLogin = () => {
    const stytch = getStytchClient();
    if (!stytch) {
      toast({
        title: "Error",
        description: "Authentication service is not configured",
        variant: "destructive",
      });
      return;
    }
    const redirectUrl = `${window.location.origin}/authenticate`;
    stytch.oauth.google.start({
      login_redirect_url: redirectUrl,
      signup_redirect_url: redirectUrl,
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-4">
        <Button
          variant="ghost"
          onClick={() => setLocation("/")}
          data-testid="button-back-home"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to home
        </Button>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-login-title">Sign In</CardTitle>
            <CardDescription>
              Choose how you'd like to sign in
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="flex flex-col items-center gap-4 py-4 text-center" data-testid="text-magic-link-sent">
                <CheckCircle2 className="h-12 w-12 text-green-500" />
                <div>
                  <p className="font-medium text-lg">Check your email</p>
                  <p className="text-muted-foreground mt-1">
                    We sent a login link to <strong>{email}</strong>
                  </p>
                  <p className="text-muted-foreground text-sm mt-2">
                    Click the link in the email to sign in. The link expires in 60 minutes.
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => { setSent(false); setEmail(""); }}
                  data-testid="button-try-different-email"
                >
                  Use a different email
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={handleGoogleLogin}
                  data-testid="button-google-login"
                >
                  <SiGoogle className="mr-2 h-4 w-4" />
                  Continue with Google
                </Button>

                <div className="relative">
                  <Separator />
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 text-xs text-muted-foreground">
                    or
                  </span>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-email"
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={isSending || !email.trim()}
                    data-testid="button-send-magic-link"
                  >
                    {isSending ? "Sending..." : "Send login link"}
                  </Button>
                </form>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
