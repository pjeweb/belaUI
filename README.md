# BelaUI Fork (pjeweb)

> [!IMPORTANT]
> **Recommended alternative:** If you are setting up a new encoder or looking for active development, use **[CeraLive](https://ceralive.tv)** ([CERALIVE/CeraUI](https://github.com/CERALIVE/CeraUI), [documentation](https://docs.ceralive.tv)) instead. CeraLive is a modern replacement built around a Svelte 5 PWA, the Rust `cerastream` engine, native IPv6 support, improved multi-modem and Wi-Fi management, full system images, and OTA updates.
>
> This fork is now in light maintenance mode for existing BELABOX installations (security fixes, bug fixes, and dependency updates) and is no longer receiving major new features.

This is a fork of the default BELABOX UI (belaUI) that ported the code to TypeScript and ESM (ECMAScript Modules).

The current source includes the upstream catch-up through official belaUI `6659308`: BCRPT relay probing and low-MTU handling, guarded autostart, slider locks and statistics layout updates. See [upstream synchronization](docs/upstream-parity.md) for the commit mapping, runtime requirements, preserved local-subnet behavior and device qualification checklist.

See [branches and CI/CD](docs/automation.md) for the `main` development branch, dedicated upstream mirror, validation artifacts and tag-based releases.

## Moblink support

This fork previously integrated [datagutt/moblink-rust](https://github.com/datagutt/moblink-rust). That integration has been removed in favor of installing the standalone moblink service directly: [Install moblink on your BELABOX](https://github.com/datagutt/moblink-rust#use-on-belabox).

## Install the fork on your BELABOX

The installer downloads the latest published release. To deploy the current checkout, build it and follow the local deployment steps below.

> **Note:** Replacing the original UI directly may cause issues. When your BELABOX is updated, it can revert the UI. Ensure you monitor updates and reapply the override after updates.

- Enable SSH for the default user (`user`) on your existing belaUI
- Connect to the BELABOX via SSH (use Putty on Windows, JuiceSSH on Android)
- Then run:
  ```bash
  wget -qO- https://raw.githubusercontent.com/pjeweb/belaUI/main/install.sh | bash
  ```
- To get back to the default belaUI, you can then run `sudo bash /opt/belaUI/reset-to-default.sh` through SSH.

## Development

### Prerequisites

Development and CI use [Bun](https://bun.sh/docs/installation) **1.5.0**, pinned in `package.json` and the workflows.

### Install dependencies

To install the dependencies, you can use the following command:

```bash
bun install --frozen-lockfile
```

Run typechecks, device-free regression tests and formatting/lint checks with `bun run check`. This checks the UI application and Vite configuration directly rather than only the empty project-reference config.

### WebSocket protocol

The browser UI and the remote relay connection use a JSON WebSocket protocol. See [docs/websocket-protocol.md](docs/websocket-protocol.md) for the message types, authentication flow and payload shapes.

### Run locally on dev machine

Local development is not really supported. Ideally you have a BELABOX to test changes. Build for production (see below) and deploy with the deploy script (see above).

You can run the UI locally with the following command:

```bash
bun run dev:ui
```

To run the server locally, you can use the following command:

```bash
bun run dev:server
```

### Build for production

To build the UI for production, you can use the following command:

```bash
bun run build
```

## Install built version to BELABOX

### Preparation

It is recommended to create an SSH key pair and install public key on the BELABOX, since the deployment script uses
multiple ssh calls that would require you to type the password each time.

You can follow this tutorial to generate the key
pair: https://www.digitalocean.com/community/tutorials/how-to-set-up-ssh-keys-on-ubuntu-22-04

### Set up on the BELABOX

- Enable SSH for the default user (`user`) and connect via SSH
- Enable SSH on boot to make things easier (`sudo systemctl enable ssh`)
- Use `sudo su` to get root privileges and add to the authorized keys for the root user.
  Add the generated public ssh key to `/root/.ssh/authorized_keys` or create the file if it does not exist yet:
    1) Create the directory if it does not exist: `mkdir -p /root/.ssh`
    2) Append your ssh key to the `authorized_keys` file (replace `ssh-...` with your generated public key):
       `echo "ssh-..." >> /root/.ssh/authorized_keys`).
- Install rsync (`sudo apt install rsync`)
- Install an editor (e.g. `sudo apt install nano`)

### Set up on host (currently tested on macOS)

- Install the generated private ssh key on the host (e.g. `~/.ssh/id_rsa` and `~/.ssh/id_rsa.pub`)
- It might be necessary or recommended to install a newer version of rsync from brew or similar (not tested if
  necessary)
- Run the deployment script by specifying the SSH target as an argument. For example, to deploy as root to a host at 192.168.100.100, run:

```bash
./deploy-to-local.sh root@192.168.100.100
```

### Reset to default belaUI

To reset the BELABOX to the default belaUI, you can run the reset script from the host (`./reset-local.sh`).

## License

This project is licensed under the **GPL-3.0 License**. See the [LICENSE](LICENSE) file for more details.
