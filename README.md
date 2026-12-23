# Taskmeow

This is a simple todo list app that showcases the capabilities of the Teams Platform. It's deployed to https://taskmeow.com. You can sideload it into your Teams Client using one of the app packages from the manifest folder.

![GitHub License](https://img.shields.io/github/license/ydogandjiev/taskmeow)
![GitHub commit activity](https://img.shields.io/github/commit-activity/y/ydogandjiev/taskmeow?logo=github)
![GitHub top language](https://img.shields.io/github/languages/top/ydogandjiev/taskmeow?logo=javascript)
[![Azure DevOps builds](https://img.shields.io/azure-devops/build/ydogandjiev/35dab36f-5d13-406c-afa8-9b2b906763c4/16?logo=azurepipelines)](https://ydogandjiev.visualstudio.com/taskmeow/_build/latest?definitionId=16)
[![Azure DevOps releases](https://img.shields.io/azure-devops/release/ydogandjiev/35dab36f-5d13-406c-afa8-9b2b906763c4/4/4?logo=azurepipelines)](https://ydogandjiev.visualstudio.com/taskmeow/_release?_a=releases&definitionId=4)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Ftaskmeow.com&logo=microsoftedge)](https://taskmeow.com)

## Installing

Use Node.js 22 LTS for development and deployment (minimum 20.19.0).
The MongoDB driver requires MongoDB 4.4 or later; verify the deployed database's
compatibility before rolling out this upgrade, and prefer a supported server release.

```bash
git clone https://github.com/ydogandjiev/taskmeow.git
cd taskmeow
yarn install
```

On a Microsoft-managed device, install both client and server dependencies
through the Microsoft package proxy instead:

```bash
yarn install-msit
```

This command temporarily redirects the lockfile URLs to the proxy and restores
the original lockfiles afterward, including when installation fails or is
interrupted. It does not change your global registry configuration.

Run server tests with `yarn test:server`. Database regression tests use a
temporary, loopback-only MongoDB instance, download its binary on the first run,
and do not connect to the database configured in `.env`.

## Running The App

The template can be run in development, or in production. For development, use the following workflow.

### Configure environment

Create a `.env` file at the root of the repository with the following values:

```bash
APPSETTING_AAD_ApplicationId="<AAD App ID>"
APPSETTING_AAD_ApplicationSecret="<AAD App Secret>"
APPSETTING_AAD_BaseUri="https://dev.taskmeow.com"
APPSETTING_HOSTNAME="dev.taskmeow.com"
SQLCONNSTR_DbUri="<DB Uri>"
SQLCONNSTR_DbUsername="<DB Username>"
SQLCONNSTR_DbPassword="<DB Password>"
APPINSIGHTS_INSTRUMENTATIONKEY="AppInsights Instrumentation Key"
```

### Start Create React App and Express Server

```bash
yarn start
```

### Start Cloudflare Tunnel

Configure your Cloudflare Tunnel public hostname `dev.taskmeow.com` to forward to
`http://localhost:3001`. Express serves the built React app on this port, so run
`yarn build` initially and after frontend changes.

For a locally managed named tunnel, install `cloudflared` and run:

```bash
yarn tunnel <TUNNEL_NAME_OR_UUID>
```

For a remotely managed tunnel, use the connector command from Cloudflare instead.
Keep tunnel tokens and credentials outside the repository. If the connector is
already running as a service, no additional tunnel process is needed.

The development Entra redirect URLs, exposed API URI, Azure Bot messaging
endpoint, and Teams app packages must use `dev.taskmeow.com`. After changing the
manifests, upload the updated packages from `manifest/int/` or `manifest/sso-int/`
to Teams. Production continues to use `taskmeow.com`.

## Building For Production

In production, you want Express to serve up your app.

### Build React App

```bash
yarn build
```

Now simply visit the Express app at 'http://localhost:3001' and you will see your app served from the 'build' folder. That's all there is to it!
