import type { Source } from "@wherefromtech/core";

/**
 * The documents this example answers from: the docs of Tidewater, a fictional backup tool.
 * Replace them with your own, or load them from your database or vector store.
 */
export const DOCS: Source[] = [
  {
    id: "readme",
    title: "Tidewater README",
    url: "https://example.com/tidewater/readme",
    text: "Tidewater is a command-line tool for encrypted, incremental backups. It is written in Rust and released under the Apache 2.0 licence. Version 2.4 is the current stable release.\n\nInstall it with `cargo install tidewater` or download a binary from the releases page. Binaries are provided for Linux, macOS and Windows. Run `tidewater init` to create a repository, then `tidewater backup <path>` to make a snapshot.",
  },
  {
    id: "design",
    title: "Tidewater design notes",
    url: "https://example.com/tidewater/design",
    text: "Each snapshot is split into chunks of 1 to 8 MiB using content-defined chunking, so unchanged data is stored only once. Chunks are encrypted with AES-256-GCM before they leave the machine. The key is derived from the repository password with Argon2id.\n\nRepositories can live on a local disk, an SFTP server or any S3-compatible object store. Tidewater keeps 7 daily, 4 weekly and 12 monthly snapshots by default when `tidewater prune` runs. Restores can target a single file or a whole snapshot.",
  },
  {
    id: "faq",
    title: "Tidewater FAQ",
    url: "https://example.com/tidewater/faq",
    text: "Can I recover a backup without the password? No. The password never leaves your machine, so nobody can recover the data without it.\n\nDoes Tidewater compress data? Not in version 2.4. Compression is planned for version 3.\n\nHow do I check that a backup is intact? Run `tidewater check`, which verifies every chunk against its checksum.",
  },
];
