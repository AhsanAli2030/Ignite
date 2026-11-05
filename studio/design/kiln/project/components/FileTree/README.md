# FileTree

The file tree lists a project's generated spec folder in Technical view: folders that fold, files with a type icon, the file you are reading, the file Studio is writing right now, and the files that changed since the previous version.

## Anatomy
- **Rows** are 28px (`control-sm`) with `radius-sm`, a 14px caret (folders only), a 14px type icon, the name in mono (`code-sm`, 12/18), and marks on the right.
- **Names:** the stem is in the row colour, the suffixes are `text-muted` (`appointment-reminders` bright, `.workflow.json` quiet). A long name truncates at its end with an ellipsis (`appointment-reminders.wo…`); the type icon still says what it is, and while clipped the name carries the full text in `data-tip`.
- **Icons:** `folder` / `folder-open` for folders, `file-text` for markdown, `brackets-curly` for JSON, `file-code` for anything else Studio writes.
- **Indentation** is 16px per level. A 1px `line` guide runs under each open folder's caret; it becomes `line-strong` while the pointer is over the tree, and rows paint over it.
- **Marks:** the live dot (`k-live`) means Studio is writing that file; a 6px hollow ring in `text-muted` means it differs from the previous version. Both have a tooltip and a hidden word. A closed folder shows the marks of what it holds.

## States
- **Rest:** `text-secondary`.
- **Hover:** `surface-hover` fill, `text`; fine pointers only (`dur-hover`).
- **Pressed:** `surface-active` fill, and the row scales to 0.985 over `dur-press`.
- **Selected:** `surface-active` fill, `ink` text and icon, `aria-selected="true"`.
- **Focus:** the 2px `focus` ring at a 2px offset on the focused row (not its whole branch).
- **Live:** the file icon turns `ember-text` and the ember dot shows. Both go the moment the file is finished.
- **Cooling** (just written): `ember-soft` fades to nothing over `dur-highlight` with `ease-cool`.
- **Changed:** the hollow ring. Never colour alone.

## Motion
- **Open a folder:** the caret turns 90deg over `dur-hover` with `ease-out`, and the children fade in while rising 4px, also in `dur-hover`. Closing is instant. Nothing animates height.
- **Moving between files** with the arrows never animates.
- **A file arriving:** a 4px rise and fade (`dur-enter`), then the tint **cools** over `dur-highlight`. The previous live file cools the same way as its dot goes.
- Reduced motion: the caret does not turn and nothing rises; the fades stay.

## Simple vs Technical
Technical only. In Simple, the Plan view says the same in words and there is no file list.

## Accessibility
`role="tree"` with `treeitem` children, `aria-level`, `aria-expanded` on folders and `aria-selected` on files; nested lists are `role="group"`. One item is in the tab order (roving `tabindex`). Keys: Up and Down move, Right opens a folder or steps in, Left closes it or steps out, Home and End jump, Enter or Space opens the file or toggles the folder. Marks carry a hidden word.

## Writing
Real file names as they are on disk, never a friendly title. No counts on folders, no captions. Tooltips: "Writing", "Changed since version 1".

## Markup
```html
<ul class="k-filetree" role="tree" aria-label="Spec files">
  <li class="k-filetree__item" role="treeitem" aria-level="1" aria-expanded="true" style="--d:0">
    <div class="k-filetree__row">
      <svg class="k-i k-i--sm k-filetree__caret"><use href="#ph-caret-right"/></svg>
      <svg class="k-i k-i--sm k-filetree__icon k-filetree__icon--closed"><use href="#ph-folder"/></svg>
      <svg class="k-i k-i--sm k-filetree__icon k-filetree__icon--open"><use href="#ph-folder-open"/></svg>
      <span class="k-filetree__name" data-full="workflows">workflows</span>
    </div>
    <ul class="k-filetree__group" role="group">
      <li class="k-filetree__item is-live" role="treeitem" aria-level="2" aria-selected="false" style="--d:1">
        <div class="k-filetree__row"><span class="k-filetree__spacer"></span>
          <svg class="k-i k-i--sm k-filetree__icon"><use href="#ph-brackets-curly"/></svg>
          <span class="k-filetree__name" data-full="appointment-reminders.workflow.json">appointment-reminders<span class="k-filetree__ext">.workflow.json</span></span>
          <span class="k-filetree__marks"><span class="k-filetree__mark" data-tip="Writing"><span class="k-live"></span></span></span>
        </div>
      </li>
    </ul>
  </li>
</ul>
```
`--d` is the depth (0 at the root). The host sets `data-tip` from `data-full` while the name is clipped.
