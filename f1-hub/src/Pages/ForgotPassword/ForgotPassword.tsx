import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import PageLoader from '../../Components/PageLoader/PageLoader';
import { useAuth } from '../../hooks/useAuth';
import { ApiError } from '../../services/api/apiConfig';
import {
  requestPasswordReset,
  resetPasswordWithToken,
  verifyResetOtp,
} from '../../services/api/authApi';
import '../../styles/auth.css';

type ResetStep = 'email' | 'otp' | 'reset' | 'success';

const RESEND_COOLDOWN_SECONDS = 60;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ForgotPassword() {
  const { loading, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step !== 'success') {
      return;
    }
    const redirectTimer = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, 2500);
    return () => window.clearTimeout(redirectTimer);
  }, [step, navigate]);

  if (loading) {
    return <PageLoader />;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setInfoMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await requestPasswordReset(normalizedEmail);
      setEmail(normalizedEmail);
      setOtp('');
      setInfoMessage(msg);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStep('otp');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to send verification code right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (resending || submitting || cooldown > 0) {
      return;
    }
    setError(null);
    setInfoMessage(null);
    setResending(true);
    try {
      const msg = await requestPasswordReset(email);
      setOtp('');
      setInfoMessage(msg);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to resend verification code right now. Please try again.');
      }
    } finally {
      setResending(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setInfoMessage(null);

    const cleanedOtp = otp.trim();
    if (!/^\d{5}$/.test(cleanedOtp)) {
      setError('Please enter the 5-digit verification code sent to your email.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await verifyResetOtp({ email, otp: cleanedOtp });
      setResetToken(result.resetToken);
      setInfoMessage('Verification code confirmed. Create your new password below.');
      setStep('reset');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to verify code right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setInfoMessage(null);

    if (newPassword.length < 8 || newPassword.length > 128) {
      setError('Password must be between 8 and 128 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await resetPasswordWithToken({
        resetToken,
        newPassword,
      });
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setInfoMessage(msg);
      setStep('success');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reset password right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const activeStepIndex =
    step === 'email' ? 1 : step === 'otp' ? 2 : step === 'reset' ? 3 : 4;

  return (
    <div className="auth-page">
      <header className="page-header">
        <h1 className="page-title">Reset Password</h1>
        <p className="page-subtitle">
          Verify your email with a 5-digit code to recover your F1 Race Hub account
        </p>
      </header>

      <section className="auth-card">
        <div className="auth-steps" aria-label="Password reset progress">
          <span className={`auth-step ${activeStepIndex >= 1 ? 'is-active' : ''}`}>
            1. Email
          </span>
          <span className={`auth-step ${activeStepIndex >= 2 ? 'is-active' : ''}`}>
            2. Verify
          </span>
          <span className={`auth-step ${activeStepIndex >= 3 ? 'is-active' : ''}`}>
            3. New Password
          </span>
        </div>

        {error && (
          <div className="auth-error auth-banner" role="alert">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="auth-success auth-banner" role="status">
            {infoMessage}
          </div>
        )}

        {step === 'email' && (
          <form className="auth-form" onSubmit={handleSendOtp} noValidate>
            <div className="auth-field">
              <label className="auth-label" htmlFor="forgot-email">
                Account Email
              </label>
              <input
                id="forgot-email"
                type="email"
                className="auth-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="driver@f1hub.local"
                disabled={submitting}
                required
              />
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={submitting}
            >
              {submitting ? 'Sending Code…' : 'Send Verification Code'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form className="auth-form" onSubmit={handleVerifyOtp} noValidate>
            <p className="auth-helper-text">
              Enter the 5-digit verification code sent to <strong>{email}</strong>.
              The code expires in 5 minutes.
            </p>

            <div className="auth-field">
              <label className="auth-label" htmlFor="reset-otp">
                5-Digit Verification Code
              </label>
              <input
                id="reset-otp"
                type="text"
                inputMode="numeric"
                pattern="\d{5}"
                maxLength={5}
                autoComplete="one-time-code"
                className="auth-input auth-otp-input"
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 5))
                }
                placeholder="•••••"
                disabled={submitting}
                required
              />
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={submitting || otp.length !== 5}
            >
              {submitting ? 'Verifying…' : 'Verify Code'}
            </button>

            <div className="auth-resend-row">
              <button
                type="button"
                className="auth-secondary-btn"
                onClick={handleResendOtp}
                disabled={resending || submitting || cooldown > 0}
              >
                {resending
                  ? 'Resending…'
                  : cooldown > 0
                    ? `Resend Code (${cooldown}s)`
                    : 'Resend Code'}
              </button>

              <button
                type="button"
                className="auth-text-btn"
                onClick={() => {
                  setError(null);
                  setInfoMessage(null);
                  setOtp('');
                  setStep('email');
                }}
                disabled={submitting}
              >
                Use a different email
              </button>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form className="auth-form" onSubmit={handleResetPassword} noValidate>
            <div className="auth-field">
              <label className="auth-label" htmlFor="new-password">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                className="auth-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                disabled={submitting}
                required
              />
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="confirm-new-password">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                className="auth-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                disabled={submitting}
                required
              />
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={submitting}
            >
              {submitting ? 'Updating Password…' : 'Reset Password'}
            </button>
          </form>
        )}

        {step === 'success' && (
          <div className="auth-form">
            <p className="auth-helper-text">
              Your password has been updated and all previous sessions were signed out.
              Redirecting to Sign In…
            </p>
            <button
              type="button"
              className="auth-submit"
              onClick={() => navigate('/login', { replace: true })}
            >
              Go to Sign In
            </button>
          </div>
        )}

        <p className="auth-footer">
          Remembered your password?{' '}
          <Link to="/login" className="auth-link">
            Back to Sign In
          </Link>
        </p>
      </section>
    </div>
  );
}

export default ForgotPassword;
