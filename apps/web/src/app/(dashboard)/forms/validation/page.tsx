'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

type FieldName = 'name' | 'email' | 'password' | 'confirm';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY: Record<FieldName, string> = {
    name: '',
    email: '',
    password: '',
    confirm: '',
};

function validate(values: Record<FieldName, string>) {
    const errors: Partial<Record<FieldName, string>> = {};
    if (!values.name.trim()) errors.name = 'Full name is required.';
    if (!values.email.trim()) errors.email = 'Email is required.';
    else if (!EMAIL_RE.test(values.email))
        errors.email = 'Enter a valid email address.';
    if (values.password.length < 8)
        errors.password = 'Password must be at least 8 characters.';
    if (values.confirm !== values.password)
        errors.confirm = 'Passwords do not match.';
    return errors;
}

export default function FormValidationPage() {
    const [values, setValues] = useState<Record<FieldName, string>>(EMPTY);
    const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>(
        {},
    );
    const [submitted, setSubmitted] = useState(false);
    const [success, setSuccess] = useState(false);

    const errors = validate(values);
    const dirty = Object.values(values).some((v) => v !== '');

    function setField(name: FieldName, value: string) {
        setValues((prev) => ({ ...prev, [name]: value }));
        setSuccess(false);
    }

    function showError(name: FieldName) {
        return (submitted || touched[name]) && Boolean(errors[name]);
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSubmitted(true);
        if (Object.keys(errors).length === 0) {
            setSuccess(true);
        } else {
            setSuccess(false);
        }
    }

    const fields: {
        name: FieldName;
        label: string;
        type: string;
        placeholder: string;
    }[] = [
        { name: 'name', label: 'Full name', type: 'text', placeholder: 'Ada Lovelace' },
        { name: 'email', label: 'Email', type: 'email', placeholder: 'ada@example.com' },
        { name: 'password', label: 'Password', type: 'password', placeholder: 'At least 8 characters' },
        { name: 'confirm', label: 'Confirm password', type: 'password', placeholder: 'Re-enter password' },
    ];

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · VALIDATION
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Validation
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Inline validation on blur and submit, no libraries.
                </p>
            </div>

            <Card className="mx-auto max-w-lg">
                <CardHeader>
                    <CardTitle className="text-base">Create your account</CardTitle>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} noValidate className="space-y-4">
                        {success && (
                            <Alert className="border-success/30 bg-success-soft text-success">
                                <CheckCircle2 />
                                <AlertTitle>Account created</AlertTitle>
                                <AlertDescription className="text-success/90">
                                    All fields are valid. Your account is ready.
                                </AlertDescription>
                            </Alert>
                        )}

                        {fields.map((f) => (
                            <div key={f.name} className="space-y-1.5">
                                <Label htmlFor={`fv-${f.name}`}>{f.label}</Label>
                                <Input
                                    id={`fv-${f.name}`}
                                    type={f.type}
                                    placeholder={f.placeholder}
                                    value={values[f.name]}
                                    aria-invalid={showError(f.name) || undefined}
                                    onChange={(e) => setField(f.name, e.target.value)}
                                    onBlur={() =>
                                        setTouched((prev) => ({
                                            ...prev,
                                            [f.name]: true,
                                        }))
                                    }
                                />
                                {showError(f.name) && (
                                    <p className="text-xs text-danger">
                                        {errors[f.name]}
                                    </p>
                                )}
                            </div>
                        ))}

                        <Button
                            type="submit"
                            disabled={!dirty}
                            className={cn('w-full')}
                        >
                            Create account
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
}
