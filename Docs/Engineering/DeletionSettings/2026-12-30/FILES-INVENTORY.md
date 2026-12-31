# Complete Files inventory

The table preserves all 18 original Files setting-name calls in source order, including conditional rows. Fourteen corresponding current controls are exposed. These counts describe the static inventory, not simultaneous visibility or complete original parity. The current Reload action is extra and is not included in the original row count.

| # | Supplied original label | Current state / binding | Remaining scope |
| --- | --- | --- | --- |
| 1 | Default file to open | exposed; prior bounded work — `defaultOpenAction / canonical openBehavior` | Broader startup/file/provider and full Settings comparison remain open. |
| 2 | File to open | exposed; conditional — `defaultOpenFilePath / canonical openBehavior` | Visible for the specific-file choice; broader suggestion/navigation parity remains open. |
| 3 | Default location for new notes | exposed; prior bounded work — `newFileLocation` | Supported local creation paths; not universal creation/API/provider parity. |
| 4 | Folder to create new notes in | exposed; conditional — `newFileFolderPath` | Visible for the folder choice; broad original filesystem semantics remain open. |
| 5 | Default location for new attachments | exposed; prior bounded work — `attachmentLocation / canonical attachmentFolderPath` | Broader attachment creation/import workflows remain separate. |
| 6 | Attachment folder path | exposed; conditional — `attachmentFolder / canonical attachmentFolderPath` | Visible for the attachment-folder choice; wider provider/placement parity remains open. |
| 7 | Subfolder name | exposed; conditional — `attachmentSubfolder / canonical attachmentFolderPath` | Visible for the subfolder choice; wider attachment placement remains open. |
| 8 | New link format | exposed; prior bounded work — `newLinkFormat` | Supported shortest/relative/absolute generation; broader link/SDK parity remains open. |
| 9 | Automatically update internal links | exposed; broader rename behavior partial — `alwaysUpdateLinks` | Supported reviewed rename/move flows use this preference. Complete original rename/link-updater/menu behavior remains partial. |
| 10 | Use [[Wikilinks]] | exposed; prior bounded work — `useWikiLinks presentation / inverse canonical useMarkdownLinks` | Supported generated links; not all original link/plugin behavior. |
| 11 | Show all file types | exposed; prior bounded work — `showUnsupportedFiles` | Files exposure does not invent an unsupported viewer or change the separate Quick switcher all-types option. |
| 12 | Confirm before deleting files | delivered in bounded deletion work — `promptDelete` | Full Settings/latest original app and broader menu contracts remain open. |
| 13 | Delete attachments when deleting files | delivered in bounded deletion work — `deleteUnlinkedAttachments` | Current supported reference graph and guarded interactive routes; broader cross-format/plugin reference coverage remains open. |
| 14 | Deleted files | delivered in bounded deletion work — `trashOption` | Native Windows/local OPFS/cache-only boundaries are explicit; no universal OS/provider trash promise. |
| 15 | Excluded files | unexposed; open | No corresponding editable control in the current Files page. |
| 16 | Override config folder | unexposed; open | No corresponding editable Files control; configuration-directory identity guards are not an override UI. |
| 17 | Allow URI callbacks | unexposed; open | No corresponding editable Files control or complete OS-handler comparison. |
| 18 | Rebuild vault cache | unexposed; open | No corresponding editable Files control; routine metadata refresh is not this original setting action. |

Original version: Obsidian1.12.7. Exact original offsets and current source information are retained in files-inventory.json. Excluded files, Override config folder, Allow URI callbacks and Rebuild vault cache remain unexposed. Automatically update internal links remains partial in its broader rename/link-updater behavior.
