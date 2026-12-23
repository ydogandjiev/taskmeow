import TeamsAuthService from "./teams.auth.service";

import * as microsoftTeams from "@microsoft/teams-js";

jest.mock("@microsoft/teams-js", () => ({
  authentication: {
    getAuthToken: jest.fn(),
    getUser: jest.fn(),
    authenticate: jest.fn(),
  },
  app: {
    initialize: jest.fn(),
    getContext: jest.fn(),
  },
}));

import * as msal from "@azure/msal-browser";

let authService = null;
const mockMsalFns = {
  getActiveAccount: jest.fn(),
  handleRedirectPromise: jest.fn(),
  loginPopup: jest.fn(),
  logout: jest.fn(),
  setActiveAccount: jest.fn(),
  getAllAccounts: jest.fn(),
  acquireTokenSilent: jest.fn(),
};

afterEach(() => {
  jsdom.reconfigure({ url: "http://localhost/" });
  jest.resetAllMocks();
});

beforeEach(async () => {
  jest
    .spyOn(msal.PublicClientApplication, "createPublicClientApplication")
    .mockImplementation(() => {
      return Promise.resolve(mockMsalFns);
    });

  authService = new TeamsAuthService();
  await authService.initializeMSAL();
});

it("can be constructed", () => {
  expect(authService).toBeDefined();
  expect(
    msal.PublicClientApplication.createPublicClientApplication.mock.instances
      .length
  ).toEqual(1);
});

it("can check for callback", (done) => {
  const app = mockMsalFns;
  const mockAuthResponse = {
    account: {
      name: "John Doe",
    },
  };
  app.handleRedirectPromise.mockResolvedValue(mockAuthResponse);

  authService.isCallback().then((isCallback) => {
    expect(isCallback).toEqual(true);
    expect(app.handleRedirectPromise).toHaveBeenCalledTimes(1);
    expect(app.setActiveAccount).toHaveBeenCalledWith(mockAuthResponse.account);
    done();
  });
});

it("can initiate login", (done) => {
  const mockAuthResponse = {
    account: {
      name: "John Doe",
    },
  };

  const app = mockMsalFns;
  app.getActiveAccount.mockResolvedValue();

  microsoftTeams.app.getContext.mockImplementationOnce(() => {
    return Promise.resolve({
      user: { loginHint: "fakeUser", tenant: { id: "fakeTenantId" } },
    });
  });

  microsoftTeams.authentication.authenticate.mockImplementationOnce(
    (request) => {
      request.successCallback(mockAuthResponse);
    }
  );

  authService.login().then((user) => {
    expect(microsoftTeams.authentication.authenticate).toHaveBeenCalledTimes(1);
    expect(app.setActiveAccount).toHaveBeenCalledWith(mockAuthResponse.account);
    expect(user).toEqual(mockAuthResponse.account);
    done();
  });
});

it("can initiate logout", () => {
  const app = mockMsalFns;
  authService.logout();
  expect(app.logout).toHaveBeenCalledTimes(1);
});

it("can get token", (done) => {
  const app = mockMsalFns;
  const mockAuthResponse = {
    accessToken: "fakeToken",
  };
  app.acquireTokenSilent.mockResolvedValue(mockAuthResponse);

  microsoftTeams.app.getContext.mockImplementation(() => {
    return Promise.resolve({
      user: { loginHint: "fakeUser", tenant: { id: "fakeTenantId" } },
    });
  });

  authService.getToken().then((token) => {
    expect(app.acquireTokenSilent).toHaveBeenCalledTimes(1);
    expect(token).toEqual(mockAuthResponse.accessToken);
    done();
  });
});

it("can get user", (done) => {
  const app = mockMsalFns;
  const mockAccount = {
    name: "fakeFirst fakeLast",
    oid: "fakeOid",
  };
  app.getActiveAccount.mockResolvedValue(mockAccount);

  authService.getUser().then((user) => {
    expect(app.getActiveAccount).toHaveBeenCalledTimes(1);
    expect(user).toEqual(mockAccount);
    done();
  });
});

it.each([
  ["dev.taskmeow.com", "ab93102c-869b-4d34-a921-a31d3e7f76ef"],
  ["taskmeow.com", "36b1586d-b1da-45d2-9b32-899c3757b6f8"],
])("requests Teams tokens for the API on %s", async (hostname, appId) => {
  jsdom.reconfigure({ url: `https://${hostname}/` });
  authService = new TeamsAuthService();
  await authService.initializeMSAL();
  microsoftTeams.app.getContext.mockResolvedValue({
    user: { loginHint: "fakeUser", tenant: { id: "fakeTenantId" } },
  });
  mockMsalFns.acquireTokenSilent.mockResolvedValue({
    accessToken: "fakeToken",
  });

  await authService.getToken();

  expect(
    msal.PublicClientApplication.createPublicClientApplication
  ).toHaveBeenLastCalledWith({
    auth: {
      clientId: appId,
      redirectUri: `https://${hostname}/tab/v2/silent-end`,
      navigateToLoginRequestUrl: false,
    },
    cache: { cacheLocation: "localStorage" },
  });
  expect(mockMsalFns.acquireTokenSilent).toHaveBeenCalledWith(
    expect.objectContaining({
      scopes: [`api://${hostname}/botid-${appId}/access_as_user`],
    })
  );
});
