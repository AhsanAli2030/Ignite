'use client';

import { useRef, useState } from 'react';
import {
    Bold,
    Code,
    Italic,
    Link as LinkIcon,
    List,
    ListOrdered,
    Quote,
    Strikethrough,
    Underline,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

type ToolItem = {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    command?: string;
};

const TOOL_GROUPS: ToolItem[][] = [
    [
        { icon: Bold, label: 'Bold', command: 'bold' },
        { icon: Italic, label: 'Italic', command: 'italic' },
        { icon: Underline, label: 'Underline', command: 'underline' },
        { icon: Strikethrough, label: 'Strikethrough', command: 'strikeThrough' },
    ],
    [
        { icon: List, label: 'Bullet list', command: 'insertUnorderedList' },
        { icon: ListOrdered, label: 'Numbered list', command: 'insertOrderedList' },
        { icon: Quote, label: 'Blockquote', command: 'formatBlock' },
    ],
    [
        { icon: LinkIcon, label: 'Link' },
        { icon: Code, label: 'Code' },
    ],
];

const SAMPLE_HTML =
    '<p>The quick brown fox jumps over the lazy dog. This editor is a lightweight mock built entirely with design tokens.</p>' +
    '<p>Select some text and use the toolbar above to apply <b>bold</b>, <i>italic</i>, or <u>underline</u> formatting.</p>';

function countWords(text: string): number {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
}

export default function RichEditorPage() {
    const editorRef = useRef<HTMLDivElement>(null);
    const [wordCount, setWordCount] = useState(() => countWords(SAMPLE_HTML.replace(/<[^>]+>/g, ' ')));

    const exec = (command?: string) => {
        if (!command) return;
        try {
            if (command === 'formatBlock') {
                document.execCommand(command, false, 'blockquote');
            } else {
                document.execCommand(command, false);
            }
            editorRef.current?.focus();
        } catch {
            // execCommand may be unavailable — toolbar stays visual only.
        }
    };

    const updateWordCount = () => {
        setWordCount(countWords(editorRef.current?.textContent ?? ''));
    };

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · EDITOR
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Rich text editor
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    A toolbar-driven editable surface for composing formatted content.
                </p>
            </div>

            <Card className="overflow-hidden">
                <CardHeader className="border-b border-border py-2">
                    <div className="flex flex-wrap items-center gap-1">
                        {TOOL_GROUPS.map((group, gi) => (
                            <div key={gi} className="flex items-center gap-1">
                                {gi > 0 && (
                                    <Separator
                                        orientation="vertical"
                                        className="mx-1 h-5"
                                    />
                                )}
                                {group.map(({ icon: Icon, label, command }) => (
                                    <Button
                                        key={label}
                                        variant="ghost"
                                        size="icon"
                                        title={label}
                                        aria-label={label}
                                        onClick={() => exec(command)}
                                    >
                                        <Icon className="h-4 w-4" />
                                    </Button>
                                ))}
                            </div>
                        ))}
                    </div>
                </CardHeader>

                <CardContent className="p-0">
                    <div
                        ref={editorRef}
                        contentEditable
                        suppressContentEditableWarning
                        onInput={updateWordCount}
                        className="min-h-64 space-y-3 px-4 py-4 text-sm leading-relaxed text-foreground outline-none [&_b]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                        dangerouslySetInnerHTML={{ __html: SAMPLE_HTML }}
                    />
                </CardContent>

                <CardFooter className="justify-between border-t border-border py-3">
                    <span className="text-xs text-faint">{wordCount} words</span>
                    <Button size="sm">Save</Button>
                </CardFooter>
            </Card>
        </div>
    );
}
