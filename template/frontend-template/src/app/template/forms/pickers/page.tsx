'use client';

import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { Calendar as CalendarIcon, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';

export default function FormPickersPage() {
    const [date, setDate] = useState<Date | undefined>(new Date());
    const [time, setTime] = useState('09:30');
    const [color, setColor] = useState('#4f46e5');
    const [fileName, setFileName] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · PICKERS
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Pickers
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Date, time, color, and file selection controls.
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                {/* Date picker */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Date picker</CardTitle>
                        <CardDescription>Pick a single day from a calendar.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="w-full justify-start font-normal"
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {date ? (
                                        format(date, 'PPP')
                                    ) : (
                                        <span className="text-muted-foreground">Pick a date</span>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={date} onSelect={setDate} />
                            </PopoverContent>
                        </Popover>
                    </CardContent>
                </Card>

                {/* Time picker */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Time picker</CardTitle>
                        <CardDescription>Select an hour and minute.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-2">
                        <Label htmlFor="time">Time</Label>
                        <Input
                            id="time"
                            type="time"
                            value={time}
                            onChange={(e) => setTime(e.target.value)}
                            className="w-full"
                        />
                    </CardContent>
                </Card>

                {/* Color picker */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Color picker</CardTitle>
                        <CardDescription>Choose a color with a live swatch.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-3">
                            <Input
                                id="color"
                                type="color"
                                value={color}
                                onChange={(e) => setColor(e.target.value)}
                                className="h-10 w-14 cursor-pointer p-1"
                            />
                            <div
                                className="h-10 w-10 rounded-md border border-border-strong"
                                style={{ backgroundColor: color }}
                            />
                            <span className="font-mono text-sm uppercase text-muted-foreground">
                                {color}
                            </span>
                        </div>
                    </CardContent>
                </Card>

                {/* File upload */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">File upload</CardTitle>
                        <CardDescription>Drag and drop or browse for a file.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border-strong bg-muted/30 px-4 py-8 text-center">
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft">
                                <Upload className="h-5 w-5 text-primary" />
                            </div>
                            <div>
                                <p className="text-sm font-medium">Drag &amp; drop or browse</p>
                                <p className="mt-0.5 text-xs text-faint">
                                    {fileName ?? 'PNG, JPG, or PDF up to 10MB'}
                                </p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                Browse files
                            </Button>
                            <input
                                ref={fileInputRef}
                                type="file"
                                className="hidden"
                                onChange={(e) =>
                                    setFileName(e.target.files?.[0]?.name ?? null)
                                }
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
