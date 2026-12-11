import { operationsProtos } from "google-gax";
import { Readable } from "stream";
import { inspect } from "util";
import { Hooks, OnQueryEnd, OnStreamStart } from "./hooks.js";
import axios from "axios";
import MockAdapter from "axios-mock-adapter";

import { Customer } from "./customer.js";
import { enums, errors, services } from "./protos/index.js";
import {
  failTestIfExecuted,
  MOCK_CID,
  MOCK_CLIENT_ID,
  MOCK_CLIENT_SECRET,
  MOCK_DEVELOPER_TOKEN,
  MOCK_REFRESH_TOKEN,
  mockBuildMutateRequestAndService,
  mockBuildSearchRequestAndService,
  mockBuildSearchStreamRequestAndService,
  mockError,
  mockGaqlQuery,
  // mockGenerator,
  mockGetAccessToken,
  mockGetGoogleAdsError,
  mockMethod,
  mockMutationReturnValue,
  mockMutations,
  mockPaginatedSearch,
  mockParse,
  mockParsedValues,
  mockQuery,
  mockQueryReturnValue,
  mockQueryReturnValueUnparsed,
  mockQueryReturnValueWithSummaryRow,
  mockReportOptions,
  mockSearchOnce,
  mockSearchRawResult,
  mockSearchRawResultWithSummaryRow,
  mockStream,
  mockStreamWithSummaryRow,
  mockSummaryRow,
  mockTotalResultsCount,
  newCustomer,
} from "./testUtils.js";
import {
  MutateOptions,
  RequestOptions,
  StreamRequestOptions,
} from "./types.js";
import { googleAdsVersion } from "../src/version.js";
type google = typeof operationsProtos.google;
const google = operationsProtos.google;

const axiosMock = new MockAdapter(axios);

describe("request headers", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("sends the developer-token header when a token is configured", async () => {
    const customer = newCustomer({});
    axiosMock.onPost().reply(200, mockStream());
    mockGetAccessToken(customer);

    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(axiosMock.history.post[0].headers).toHaveProperty(
      "developer-token",
      MOCK_DEVELOPER_TOKEN
    );
  });

  it("sends no developer-token header when no token is configured", async () => {
    const customer = new Customer(
      { client_id: MOCK_CLIENT_ID, client_secret: MOCK_CLIENT_SECRET },
      { refresh_token: MOCK_REFRESH_TOKEN, customer_id: MOCK_CID }
    );
    axiosMock.onPost().reply(200, mockStream());
    mockGetAccessToken(customer);

    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(axiosMock.history.post[0].headers).not.toHaveProperty(
      "developer-token"
    );
  });
});

describe("querier", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("parses query results by default", async () => {
    const customer = newCustomer({});

    axiosMock.onPost().reply(200, mockStream());

    mockGetAccessToken(customer);

    // @ts-expect-error private method
    const { response } = await customer.querier(mockGaqlQuery);

    expect(response).toEqual(mockQueryReturnValue);
  });

  it("skips query parsing if it is disabled in the client options", async () => {
    const customer = newCustomer({}, true);

    axiosMock.onPost().reply(200, mockStream());

    mockGetAccessToken(customer);

    // @ts-expect-error private method
    const { response } = await customer.querier(mockGaqlQuery);

    expect(response).toEqual(mockQueryReturnValueUnparsed);
  });

  it("includes the total results count if provided", async () => {
    const customer = newCustomer({});

    axiosMock.onPost().reply(200, mockSearchRawResult[0]);

    mockGetAccessToken(customer);
    //@ts-expect-error private method
    const { totalResultsCount } = await customer.querier(mockGaqlQuery, {
      search_settings: {
        return_summary_row: true,
      },
    });

    console.log(totalResultsCount);

    expect(totalResultsCount).toEqual(mockTotalResultsCount);
  });

  it("calls onQueryStart when provided", async () => {
    const hooks: Hooks = {
      onQueryStart() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    const spyHook = jest.spyOn(hooks, "onQueryStart");
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      query: mockGaqlQuery,
      reportOptions: undefined,
      cancel: expect.any(Function),
      editOptions: expect.any(Function),
    });
  });

  it("calls onQueryStart asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onQueryStart() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("cancels the query when cancel() is called in onQueryStart", async () => {
    const hooks: Hooks = {
      onQueryStart({ cancel }) {
        cancel();
      },
    };
    const customer = newCustomer(hooks);
    const { mockService } = mockBuildSearchRequestAndService({ customer });
    mockParse(mockQueryReturnValue);
    const spyMockSearch = jest.spyOn(mockService, "search");
    jest.spyOn(hooks, "onQueryStart");
    // @ts-expect-error private method
    const { response } = await customer.querier(mockGaqlQuery);

    expect(spyMockSearch).not.toHaveBeenCalled();
    expect(typeof response).toEqual("undefined");
  });

  it("returns the argument of cancel() if one is provided in onQueryStart", async () => {
    const alternativeReturnValue = "return this instead";
    const hooks: Hooks = {
      onQueryStart({ cancel }) {
        cancel(alternativeReturnValue);
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    // @ts-expect-error private method
    const { response } = await customer.querier(mockGaqlQuery);

    expect(response).toEqual(alternativeReturnValue);
  });

  it("edits the requestOptions when editOptions() is called in onQueryStart", async () => {
    const hooks: Hooks = {
      onQueryStart({ editOptions }) {
        editOptions({ validate_only: true, page_size: 4 });
      },
    };
    const customer = newCustomer(hooks);
    const spyPaginatedSearch = mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    const requestOptions: RequestOptions = {
      validate_only: false,
      page_token: "abcd",
      page_size: 2,
    };
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery, requestOptions);

    expect(spyPaginatedSearch).toHaveBeenCalledWith(mockGaqlQuery, {
      validate_only: true, // changed
      page_token: "abcd",
      page_size: 4, // changed
    });
  });

  it("calls onQueryError when provided and when the query throws an error", async () => {
    const shouldThrow = true;
    const hooks: Hooks = {
      onQueryError() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    const { mockService } = mockBuildSearchRequestAndService({
      customer,
      shouldThrow,
    });
    mockParse(mockQueryReturnValue);
    const mockedError = mockGetGoogleAdsError(customer);
    const spyMockSearch = jest.spyOn(mockService, "search");
    const spyHook = jest.spyOn(hooks, "onQueryError");

    try {
      // @ts-expect-error private method
      await customer.querier(mockGaqlQuery);
      failTestIfExecuted(); // should not be called
    } catch (error) {
      expect(spyMockSearch).toThrow();
      expect(mockedError).toHaveBeenCalled();
      expect(spyHook).toHaveBeenCalled();
      expect(spyHook).toHaveBeenCalledWith({
        credentials: expect.any(Object),
        query: mockGaqlQuery,
        reportOptions: undefined,
        error: mockError,
      });
    }
  });

  it("calls onQueryError asynchronously", async () => {
    const shouldThrow = true;
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onQueryError() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockBuildSearchRequestAndService({ customer, shouldThrow });
    mockParse(mockQueryReturnValue);
    mockGetGoogleAdsError(customer);

    try {
      // @ts-expect-error private method
      await customer.querier(mockGaqlQuery);
      failTestIfExecuted(); // should not be called
    } catch (err) {
      expect(spyMockMethod).toHaveBeenCalled();
    }
  });

  it("does not call onQueryError when provided but when the query does not throw an error", async () => {
    const hooks: Hooks = {
      onQueryError() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    mockGetGoogleAdsError(customer);
    const spyHook = jest.spyOn(hooks, "onQueryError");
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(spyHook).not.toHaveBeenCalled();
  });

  it("calls onQueryEnd when provided", async () => {
    const hooks: Hooks = {
      onQueryEnd() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    const spyHook = jest.spyOn(hooks, "onQueryEnd");
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      query: mockGaqlQuery,
      reportOptions: undefined,
      response: mockQueryReturnValue,
      resolve: expect.any(Function),
    });
  });

  it("calls onQueryEnd asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onQueryEnd() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    // @ts-expect-error private method
    await customer.querier(mockGaqlQuery);

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("resolves the query with the argument of resolve() in onQueryEnd", async () => {
    const hookReturnValue = "hook return value";
    const hooks: Hooks = {
      onQueryEnd({ resolve }) {
        resolve(hookReturnValue);
      },
    };
    const customer = newCustomer(hooks);
    mockPaginatedSearch(customer);
    mockParse(mockQueryReturnValue);
    // @ts-expect-error private method
    const { response } = await customer.querier<string>(mockGaqlQuery);

    expect(response).toEqual(hookReturnValue);
  });
});

describe("streamed error responses", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("throws the GoogleAdsFailure parsed from the error response", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(
      400,
      mockStream([
        {
          error: {
            code: 400,
            message: "Request contains an invalid argument.",
            status: "INVALID_ARGUMENT",
            details: [
              {
                "@type": `type.googleapis.com/google.ads.googleads.${googleAdsVersion}.errors.GoogleAdsFailure`,
                errors: [
                  {
                    errorCode: {
                      queryError: "PROHIBITED_RESOURCE_TYPE_IN_SELECT_CLAUSE",
                    },
                    message: "Cannot select campaign.bogus.",
                  },
                ],
                requestId: "mock-request-id",
              },
            ],
          },
        },
      ])
    );

    const error = await customer.query(mockGaqlQuery).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(errors.GoogleAdsFailure);
    expect(error).toMatchObject({
      request_id: "mock-request-id",
      errors: [{ message: "Cannot select campaign.bogus." }],
    });
  });

  it("throws the API message when the error response has no failure details", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(
      403,
      mockStream([
        {
          error: {
            code: 403,
            message: "The caller does not have permission",
            status: "PERMISSION_DENIED",
          },
        },
      ])
    );

    const error = await customer.query(mockGaqlQuery).catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(errors.GoogleAdsFailure);
    expect(error).toMatchObject({
      message: "The caller does not have permission",
      cause: { status: "PERMISSION_DENIED" },
    });
  });

  it("keeps a token refresh error from queryStream instead of parsing its body as a stream", async () => {
    const customer = newCustomer({});
    const refreshError = Object.assign(new Error("invalid_grant"), {
      response: {
        status: 400,
        data: { error: "invalid_grant", error_description: "Bad Request" },
      },
    });
    jest.spyOn(customer, "getAccessToken").mockRejectedValue(refreshError);

    const consume = async () => {
      for await (const _row of customer.queryStream(mockGaqlQuery)) {
        // no rows expected
      }
    };

    await expect(consume()).rejects.toBe(refreshError);
  });

  it("keeps a token refresh error from reportStream", async () => {
    const customer = newCustomer({});
    const refreshError = Object.assign(new Error("invalid_grant"), {
      response: { status: 400, data: { error: "invalid_grant" } },
    });
    jest.spyOn(customer, "getAccessToken").mockRejectedValue(refreshError);

    const consume = async () => {
      for await (const _row of customer.reportStream(mockReportOptions)) {
        // no rows expected
      }
    };

    await expect(consume()).rejects.toBe(refreshError);
  });

  it("keeps the API message when a streamed request fails with a parsed JSON body", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(403, {
      error: {
        code: 403,
        message: "The caller does not have permission",
        status: "PERMISSION_DENIED",
      },
    });

    const consume = async () => {
      for await (const _row of customer.queryStream(mockGaqlQuery)) {
        // no rows expected
      }
    };

    const error = await consume().catch((e: unknown) => e);
    expect(error).toMatchObject({
      message: "The caller does not have permission",
      cause: { status: "PERMISSION_DENIED" },
    });
  });

  it("rejects with the parser error when the error response is not JSON", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock
      .onPost()
      .reply(502, Readable.from([Buffer.from("<html>502 Bad Gateway</html>")]));

    await expect(customer.query(mockGaqlQuery)).rejects.toThrow(
      "Parser cannot parse input: expected a value"
    );
  });
});

describe("paginatedSearch", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("returns the response of the initial query if there is no next page token", async () => {
    const customer = newCustomer({});
    mockSearchOnce({
      customer,
      response: ["a", "b", "c"],
      nextPageToken: null,
    });

    // @ts-expect-error private method
    const { response } = await customer.paginatedSearch(mockGaqlQuery, {
      page_size: 1000,
    });

    expect(response).toEqual(["a", "b", "c"]);
  });

  it("gets the next response if there is a next page token", async () => {
    const customer = newCustomer({});
    mockSearchOnce({
      customer,
      response: ["a", "b", "c"],
      nextPageToken: "token",
    });
    mockSearchOnce({
      customer,
      response: ["d", "e", "f"],
      nextPageToken: null,
    });

    // @ts-expect-error private method
    const { response } = await customer.paginatedSearch(mockGaqlQuery, {
      page_size: 1000,
    });

    expect(response).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("iterates many times until there is no next page token", async () => {
    const customer = newCustomer({});
    mockSearchOnce({ customer, response: ["a"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["b"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["c"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["d"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["e"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["f"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["g"], nextPageToken: "token" });
    mockSearchOnce({ customer, response: ["h"], nextPageToken: null });

    // @ts-expect-error private method
    const { response } = await customer.paginatedSearch(mockGaqlQuery, {
      page_size: 1000,
    });

    expect(response).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
  });

  it("includes the total results count if provided", async () => {
    const customer = newCustomer({});
    mockSearchOnce({
      customer,
      response: ["a"],
      nextPageToken: null,
      includeTotalResultsCount: true,
    });

    // @ts-expect-error private method
    const { totalResultsCount } = await customer.paginatedSearch(
      mockGaqlQuery,
      {
        page_size: 1000,
      }
    );
    expect(totalResultsCount).toEqual(mockTotalResultsCount);
  });
});

describe("search", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("includes the summary row if a summary row is returned", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockSearchRawResultWithSummaryRow[1]);

    // @ts-expect-error private method
    const { summaryRow } = await customer.search(mockGaqlQuery);

    expect(summaryRow).toEqual(mockSummaryRow);
  });

  it("includes the total results count if provided", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockSearchRawResult[0]);

    // @ts-expect-error private method
    const { totalResultsCount } = await customer.search(mockGaqlQuery);
    expect(totalResultsCount).toEqual(mockTotalResultsCount);
  });

  it("throws the API error when the error response has no failure details", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(403, {
      error: {
        code: 403,
        message: "The caller does not have permission",
        status: "PERMISSION_DENIED",
      },
    });

    // @ts-expect-error private method
    const error = await customer.search(mockGaqlQuery).catch((e) => e);

    expect(error).not.toBeInstanceOf(TypeError);
    expect(error).toMatchObject({
      message: "The caller does not have permission",
      cause: { code: 403, status: "PERMISSION_DENIED" },
    });
  });

  it.each([
    ["page_token", { page_token: "next-page" }],
    ["validate_only", { validate_only: true }],
  ])(
    "sends queries with %s to search, which supports it",
    async (_, requestOptions) => {
      const customer = newCustomer({});
      mockGetAccessToken(customer);
      axiosMock.onPost().reply(200, { results: [] });

      await customer.query(mockGaqlQuery, requestOptions);

      expect(axiosMock.history.post).toHaveLength(1);
      expect(axiosMock.history.post[0].url).toMatch(/googleAds:search$/);
      expect(JSON.parse(axiosMock.history.post[0].data)).toMatchObject(
        requestOptions
      );
    }
  );
});

describe("reportStream", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("parses reportStream results by default", async () => {
    const customer = newCustomer({});

    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream(mockReportOptions);

    const acc: unknown[] = [];
    for await (const row of stream) {
      acc.push(row);
    }

    expect(acc).toEqual(mockQueryReturnValue);
  });

  it("destroys the response stream when the consumer exits early", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);

    const json = JSON.stringify(mockSearchRawResult);
    const sourceStream = new Readable({ read: jest.fn() });
    sourceStream.push(json.slice(0, -1));

    axiosMock.onPost().reply(200, sourceStream);

    const stream = customer.reportStream(mockReportOptions);

    for await (const row of stream) {
      void row;
      break;
    }

    expect(sourceStream.destroyed).toBe(true);
  });

  it("skips reportStream parsing if it is disabled in the client options", async () => {
    const disableParsing = true;
    const customer = newCustomer({}, disableParsing);
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream(mockReportOptions);

    const acc: unknown[] = [];
    for await (const row of stream) {
      acc.push(row);
    }

    expect(acc).toEqual(mockQueryReturnValueUnparsed);
  });

  it("includes the summary row if a summary row is returned", async () => {
    const customer = newCustomer({});

    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStreamWithSummaryRow());

    const stream = customer.reportStream(mockReportOptions);

    const acc: unknown[] = [];
    for await (const row of stream) {
      acc.push(row);
    }

    expect(acc).toEqual(mockQueryReturnValueWithSummaryRow);
  });

  it("calls onStreamStart when provided", async () => {
    const hooks: Hooks = {
      onStreamStart() {
        return;
      },
    };
    const customer = newCustomer(hooks);

    const spyHook = jest.spyOn(hooks, "onStreamStart");
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream(mockReportOptions);

    const acc: unknown[] = [];
    for await (const row of stream) {
      acc.push(row);
    }

    expect(acc).toEqual(mockQueryReturnValue);

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      query: expect.any(String),
      reportOptions: mockReportOptions,
      cancel: expect.any(Function),
      editOptions: expect.any(Function),
    });
  });

  it("calls onStreamStart asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onStreamStart() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream(mockReportOptions);

    const acc: unknown[] = [];
    for await (const row of stream) {
      acc.push(row);
    }

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("cancels the query when cancel() is called in onStreamStart", async () => {
    const hooks: Hooks = {
      onStreamStart({ cancel }) {
        cancel();
      },
    };

    const customer = newCustomer(hooks);

    const stream = customer.reportStream(mockReportOptions);

    for await (const row of stream) {
      failTestIfExecuted(); // should be no rows in stream
    }

    // This will fail if not cancelled correctly because the unmocked fns will be called
  });

  it("does NOT return the argument of cancel() if one is provided in onStreamStart", async () => {
    const alternativeReturnValue = "return this instead";
    const hooks: Hooks = {
      onStreamStart({ cancel }) {
        // @ts-expect-error should not be passing an alternate value to onStreamStart
        cancel(alternativeReturnValue);
      },
    };
    const customer = newCustomer(hooks);

    const stream = customer.reportStream(mockReportOptions);

    for await (const row of stream) {
      failTestIfExecuted(); // should be no rows in stream
    }
  });

  it("edits the requestOptions when editOptions() is called in onStreamStart", async () => {
    const hooks: Hooks = {
      onStreamStart({ editOptions }) {
        editOptions({
          summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
        });
      },
    };
    const customer = newCustomer(hooks);

    const spyAxiosArgsBuilder = jest.spyOn(
      customer,
      // @ts-expect-error private method
      "prepareGoogleAdsServicePostRequestArgs"
    );

    const requestOptions: StreamRequestOptions = {
      summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_WITH_RESULTS,
    };

    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream({
      ...mockReportOptions,
      ...requestOptions,
    });

    for await (const row of stream) {
      // don't care
    }

    expect(spyAxiosArgsBuilder).toHaveBeenCalledWith(
      "searchStream",
      "mockedAccessTokenHere",
      {
        data: {
          query: expect.any(String),
          summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
        },
        responseType: "stream",
      }
    );
  });

  it("calls onStreamError when provided and when the stream throws an error", async () => {
    const hooks: Hooks = {
      onStreamError() {
        return;
      },
    };
    const spyHook = jest.spyOn(hooks, "onStreamError");

    const customer = newCustomer(hooks);

    mockGetAccessToken(customer);

    try {
      axiosMock.onPost().networkError();

      const stream = customer.reportStream({
        ...mockReportOptions,
      });

      for await (const row of stream) {
        failTestIfExecuted(); // should not be called
      }

      failTestIfExecuted(); // should not be called
    } catch (error) {
      expect(spyHook).toHaveBeenCalled();
      expect(spyHook).toHaveBeenCalledWith({
        credentials: expect.any(Object),
        query: expect.any(String),
        reportOptions: mockReportOptions,
        error: expect.any(Error),
      });
    }
  });

  it("calls onStreamError asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onStreamError() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };

    const customer = newCustomer(hooks);

    mockGetAccessToken(customer);

    try {
      axiosMock.onPost().networkError();

      const stream = customer.reportStream({
        ...mockReportOptions,
      });

      for await (const row of stream) {
        failTestIfExecuted(); // should not be called
      }

      failTestIfExecuted(); // should not be called
    } catch (error) {
      expect(spyMockMethod).toHaveBeenCalled();
    }
  });

  it("does not call onStreamError when provided but when the query does not throw an error", async () => {
    const hooks: Hooks = {
      onStreamError() {
        return;
      },
    };
    const spyHook = jest.spyOn(hooks, "onStreamError");

    const customer = newCustomer(hooks);

    mockGetAccessToken(customer);

    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream({
      ...mockReportOptions,
    });

    for await (const row of stream) {
      // don't care
    }

    expect(spyHook).not.toHaveBeenCalled();
  });
});

describe("reportStreamRaw", () => {
  afterEach(() => jest.resetAllMocks());

  it("does not parse any results", async () => {
    const customer = newCustomer({});
    const { mockStreamData, mockStreamEnd } =
      mockBuildSearchStreamRequestAndService(customer);
    const mockedParse = mockParse(mockParsedValues);
    await customer.reportStreamRaw(mockReportOptions);
    mockStreamData(mockQueryReturnValue);
    mockStreamEnd();

    expect(mockedParse).not.toHaveBeenCalled();
  });

  it("calls onStreamStart when provided", async () => {
    const hooks: Hooks = {
      onStreamStart() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    const { mockStreamData, mockStreamEnd } =
      mockBuildSearchStreamRequestAndService(customer);
    const spyHook = jest.spyOn(hooks, "onStreamStart");
    await customer.reportStreamRaw(mockReportOptions);
    mockStreamData(mockQueryReturnValue);
    mockStreamEnd();

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      query: expect.any(String),
      reportOptions: mockReportOptions,
      cancel: expect.any(Function),
      editOptions: expect.any(Function),
    });
  });

  it("calls onStreamStart asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onStreamStart() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    const { mockStreamData, mockStreamEnd } =
      mockBuildSearchStreamRequestAndService(customer);
    await customer.reportStreamRaw(mockReportOptions);
    mockStreamData(mockQueryReturnValue);
    mockStreamEnd();

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("cancels the query when cancel() is called in onStreamStart", async () => {
    const hooks: Hooks = {
      onStreamStart({ cancel }) {
        cancel();
      },
    };
    const customer = newCustomer(hooks);
    const { spyBuild } = mockBuildSearchStreamRequestAndService(customer);
    const stream = await customer.reportStreamRaw(mockReportOptions);

    expect(stream).not.toBeDefined();
    expect(spyBuild).not.toHaveBeenCalled();
  });

  it("edits the requestOptions when editOptions() is called in onStreamStart", async () => {
    const hooks: Hooks = {
      onStreamStart({ editOptions }) {
        editOptions({
          summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
        });
      },
    };
    const customer = newCustomer(hooks);
    const { spyBuild, mockStreamData, mockStreamEnd } =
      mockBuildSearchStreamRequestAndService(customer);
    const requestOptions: StreamRequestOptions = {
      summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_WITH_RESULTS,
    };
    await customer.reportStreamRaw({
      ...mockReportOptions,
      ...requestOptions,
    });
    mockStreamData(mockQueryReturnValue);
    mockStreamEnd();

    expect(spyBuild).toHaveBeenCalledWith(mockGaqlQuery, {
      summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
    });
  });
});

describe("querier callers", () => {
  it("query calls querier and returns the response", async () => {
    const customer = newCustomer();
    const mockedQuery = mockQuery(customer);
    const res = await customer.query(mockGaqlQuery);

    expect(mockedQuery).toHaveBeenCalled();
    expect(mockedQuery).toHaveBeenCalledWith(mockGaqlQuery, expect.any(Object));
    expect(res).toEqual(mockQueryReturnValue);
  });

  it("report calls querier and returns the response", async () => {
    const customer = newCustomer();
    const mockedQuery = mockQuery(customer);
    const res = await customer.report(mockReportOptions);

    expect(mockedQuery).toHaveBeenCalled();
    expect(mockedQuery).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      mockReportOptions
    );
    expect(res).toEqual(mockQueryReturnValue);
  });

  it("reportCount calls querier and returns the total results count", async () => {
    const customer = newCustomer();
    const mockedQuery = mockQuery(customer);
    const res = await customer.reportCount(mockReportOptions);

    expect(mockedQuery).toHaveBeenCalled();
    expect(mockedQuery).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      mockReportOptions,
      false // use hooks should be false for reportCount
    );
    expect(res).toEqual(mockTotalResultsCount);
  });
});

describe("mutateResources", () => {
  afterEach(() => jest.resetAllMocks());

  it("calls onMutationStart when provided", async () => {
    const hooks: Hooks = {
      onMutationStart() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    const spyHook = jest.spyOn(hooks, "onMutationStart");
    await customer.mutateResources(mockMutations);

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      method: "GoogleAdsService.mutate",
      isServiceCall: false,
      mutations: mockMutations,
      mutateOptions: {},
      cancel: expect.any(Function),
      editOptions: expect.any(Function),
    });
  });

  it("gives every mutation hook the effective mutate options", async () => {
    const seen: Record<string, unknown> = {};
    const hooks: Hooks = {
      onMutationStart({ mutateOptions, editOptions }) {
        seen.start = { ...mutateOptions };
        editOptions({ partial_failure: true });
      },
      onMutationEnd({ mutateOptions }) {
        seen.end = { ...mutateOptions };
      },
    };
    const customer = newCustomer(hooks);
    const { spyBuild } = mockBuildMutateRequestAndService({ customer });
    const callerOptions: MutateOptions = { validate_only: true };

    await customer.mutateResources(mockMutations, callerOptions);

    expect(seen.start).toEqual({ validate_only: true });
    expect(seen.end).toEqual({ validate_only: true, partial_failure: true });
    expect(spyBuild).toHaveBeenCalledWith(mockMutations, {
      validate_only: true,
      partial_failure: true,
    });
    expect(callerOptions).toEqual({ validate_only: true });
  });

  it("gives onMutationError the mutate options", async () => {
    let seen: unknown;
    const hooks: Hooks = {
      onMutationError({ mutateOptions }) {
        seen = mutateOptions;
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer, shouldThrow: true });

    await customer
      .mutateResources(mockMutations, { validate_only: true })
      .catch(() => undefined);

    expect(seen).toEqual({ validate_only: true });
  });

  it("calls onMutationStart asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onMutationStart() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    await customer.mutateResources(mockMutations);

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("cancels the query when cancel() is called in onMutationStart", async () => {
    const hooks: Hooks = {
      onMutationStart({ cancel }) {
        cancel();
      },
    };
    const customer = newCustomer(hooks);
    const { mockService } = mockBuildMutateRequestAndService({ customer });
    const spyMockMutate = jest.spyOn(mockService, "mutate");
    const res = await customer.mutateResources(mockMutations);

    expect(spyMockMutate).not.toHaveBeenCalled();
    expect(typeof res).toEqual("undefined");
  });

  it("returns the argument of cancel() if one is provided in onMutationStart", async () => {
    const alternativeReturnValue = "return this instead";
    const hooks: Hooks = {
      onMutationStart({ cancel }) {
        cancel(alternativeReturnValue);
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    const res = await customer.mutateResources(mockMutations);

    expect(res).toEqual(alternativeReturnValue);
  });

  it("edits the mutationOptions when editOptions() is called in onQueryStart", async () => {
    const hooks: Hooks = {
      onMutationStart({ editOptions }) {
        editOptions({
          validate_only: true,
          response_content_type: enums.ResponseContentType.MUTABLE_RESOURCE,
        });
      },
    };
    const customer = newCustomer(hooks);
    const { spyBuild } = mockBuildMutateRequestAndService({ customer });
    const mutateOptions: MutateOptions = {
      validate_only: false,
      partial_failure: true,
      response_content_type: enums.ResponseContentType.RESOURCE_NAME_ONLY,
    };
    await customer.mutateResources(mockMutations, mutateOptions);

    expect(spyBuild).toHaveBeenCalledWith(mockMutations, {
      validate_only: true, // changed
      partial_failure: true,
      response_content_type: enums.ResponseContentType.MUTABLE_RESOURCE, // changed
    });
  });

  it("calls onMutationError when provided and when the query throws an error", async () => {
    const shouldThrow = true;
    const hooks: Hooks = {
      onMutationError() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    const { mockService } = mockBuildMutateRequestAndService({
      customer,
      shouldThrow,
    });
    const mockedError = mockGetGoogleAdsError(customer);
    const spyMockMutate = jest.spyOn(mockService, "mutate");
    const spyHook = jest.spyOn(hooks, "onMutationError");

    try {
      await customer.mutateResources(mockMutations);
      failTestIfExecuted(); // should not be called
    } catch (error) {
      expect(spyMockMutate).toThrow();
      expect(mockedError).toHaveBeenCalled();
      expect(spyHook).toHaveBeenCalled();
      expect(spyHook).toHaveBeenCalledWith({
        credentials: expect.any(Object),
        method: "GoogleAdsService.mutate",
        isServiceCall: false,
        mutations: mockMutations,
        mutateOptions: {},
        error: mockError,
      });
    }
  });

  it("calls onMutationError asynchronously", async () => {
    const shouldThrow = true;
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onMutationError() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer, shouldThrow });
    mockGetGoogleAdsError(customer);

    try {
      await customer.mutateResources(mockMutations);
      failTestIfExecuted(); // should not be called
    } catch (error) {
      expect(spyMockMethod).toHaveBeenCalled();
    }
  });

  it("does not call onMutationError when provided but when the query does not throw an error", async () => {
    const shouldThrow = false;
    const hooks: Hooks = {
      onMutationError() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    const { mockService } = mockBuildMutateRequestAndService({
      customer,
      shouldThrow,
    });
    mockGetGoogleAdsError(customer);
    const spyMockMutate = jest.spyOn(mockService, "mutate");
    const spyHook = jest.spyOn(hooks, "onMutationError");
    await customer.mutateResources(mockMutations);

    expect(spyMockMutate).not.toThrow();
    expect(spyHook).not.toHaveBeenCalled();
  });

  it("calls onMutationEnd when provided", async () => {
    const hooks: Hooks = {
      onMutationEnd() {
        return;
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    const spyHook = jest.spyOn(hooks, "onMutationEnd");
    await customer.mutateResources(mockMutations);

    expect(spyHook).toHaveBeenCalled();
    expect(spyHook).toHaveBeenCalledWith({
      credentials: expect.any(Object),
      method: "GoogleAdsService.mutate",
      isServiceCall: false,
      mutations: mockMutations,
      mutateOptions: {},
      response: mockMutationReturnValue,
      resolve: expect.any(Function),
    });
  });

  it("calls onMutationEnd asynchronously", async () => {
    const container = mockMethod();
    const spyMockMethod = jest.spyOn(container, "method");
    const hooks: Hooks = {
      async onMutationEnd() {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        container.method();
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    await customer.mutateResources(mockMutations);

    expect(spyMockMethod).toHaveBeenCalled();
  });

  it("resolves the query with the argument of resolve() in onMutationEnd", async () => {
    const hookReturnValue = "hook return value";
    const hooks: Hooks = {
      onMutationEnd({ resolve }) {
        resolve(hookReturnValue);
      },
    };
    const customer = newCustomer(hooks);
    mockBuildMutateRequestAndService({ customer });
    const res = await customer.mutateResources(mockMutations);

    expect(res).toEqual(hookReturnValue);
  });

  it("should decode partial failure errors if present on the response", async () => {
    // Prepare an error buffer
    const failureMessage = new errors.GoogleAdsFailure({
      errors: [
        {
          error_code: new errors.ErrorCode({
            request_error: errors.RequestErrorEnum.RequestError.BAD_RESOURCE_ID,
          }),
          message: "error message",
          location: {
            field_path_elements: [
              {
                field_name: "fake field",
                index: 0,
              },
            ],
          },
        },
      ],
    });

    const failureBuffer =
      errors.GoogleAdsFailure.encode(failureMessage).finish();

    // Mock request and response for mutate call
    const customer = newCustomer();

    mockBuildMutateRequestAndService({
      customer,
      request: new services.MutateGoogleAdsRequest({
        partial_failure: true,
      }),
      response: new services.MutateGoogleAdsResponse({
        partial_failure_error: new google.rpc.Status({
          details: [
            {
              type_url: `google.ads.googleads.${googleAdsVersion}.errors.GoogleAdsFailure`,
              value: failureBuffer,
            },
          ],
        }),
      }),
    });

    const response = await customer.mutateResources(mockMutations, {
      partial_failure: true,
    });

    expect(
      response.partial_failure_error instanceof errors.GoogleAdsFailure
    ).toEqual(true);
    expect(response.partial_failure_error).toEqual(failureMessage);
  });
});

describe("mutateResources policy exemptions", () => {
  it.each([
    ["omitted", undefined],
    ["create", "create" as const],
  ])(
    "keeps exempt_policy_violation_keys when the operation is %s",
    (_, operation) => {
      const customer = newCustomer({});
      // @ts-expect-error protected method
      const { request } = customer.buildMutationRequestAndService([
        {
          entity: "ad_group_criterion",
          operation,
          resource: { ad_group: "customers/1/adGroups/2" },
          exempt_policy_violation_keys: [{ policy_name: "trademark" }],
        },
      ]);

      const decoded = services.MutateGoogleAdsRequest.toObject(
        services.MutateGoogleAdsRequest.decode(
          services.MutateGoogleAdsRequest.encode(request).finish()
        )
      );

      expect(
        decoded.mutate_operations[0].ad_group_criterion_operation
          .exempt_policy_violation_keys
      ).toEqual([{ policy_name: "trademark" }]);
    }
  );
});

describe("stream request options", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  const summaryRowSetting = enums.SummaryRowSetting.SUMMARY_ROW_WITH_RESULTS;

  it("sends summary_row_setting from queryStream to searchStream", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.queryStream(mockGaqlQuery, {
      summary_row_setting: summaryRowSetting,
    });
    for await (const row of stream) row;

    expect(axiosMock.history.post[0].url).toMatch(/googleAds:searchStream$/);
    expect(JSON.parse(axiosMock.history.post[0].data)).toEqual({
      query: mockGaqlQuery,
      summary_row_setting: summaryRowSetting,
    });
  });

  it("sends only summary_row_setting from reportStream to searchStream", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());

    const stream = customer.reportStream({
      ...mockReportOptions,
      summary_row_setting: summaryRowSetting,
    });
    for await (const row of stream) row;

    const body = JSON.parse(axiosMock.history.post[0].data);
    expect(Object.keys(body).sort()).toEqual(["query", "summary_row_setting"]);
    expect(body.summary_row_setting).toBe(summaryRowSetting);
  });

  it("rejects search-only options at compile time", () => {
    const customer = newCustomer({});
    const typeChecks = () => {
      // @ts-expect-error searchStream has no page_token
      customer.queryStream(mockGaqlQuery, { page_token: "next-page" });
      // @ts-expect-error searchStream has no validate_only
      customer.queryStream(mockGaqlQuery, { validate_only: true });
      customer.reportStream({
        ...mockReportOptions,
        // @ts-expect-error searchStream has no search_settings
        search_settings: { return_summary_row: true },
      });
    };
    expect(typeChecks).toBeInstanceOf(Function);
  });
});

describe("max_reporting_rows on buffered queries", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  const uncappedQuery = "SELECT campaign.id FROM campaign";
  const rows = [
    { campaign: { resourceName: "customers/1/campaigns/1", id: "1" } },
    { campaign: { resourceName: "customers/1/campaigns/2", id: "2" } },
  ];

  function cappedCustomer(max_reporting_rows: number) {
    const customer = new Customer(
      {
        client_id: MOCK_CLIENT_ID,
        client_secret: MOCK_CLIENT_SECRET,
        max_reporting_rows,
      },
      { customer_id: MOCK_CID, refresh_token: MOCK_REFRESH_TOKEN }
    );
    mockGetAccessToken(customer);
    return customer;
  }

  it("rejects searchStream-backed queries that return more rows than the cap", async () => {
    axiosMock.onPost().reply(200, mockStream([{ results: rows }]));

    await expect(cappedCustomer(1).query(uncappedQuery)).rejects.toThrow(
      'Exceeded the maximum number of rows set by "max_reporting_rows" (1).'
    );
  });

  it("rejects paginated queries that return more rows than the cap", async () => {
    axiosMock.onPost().reply(200, { results: rows });

    await expect(
      cappedCustomer(1).query(uncappedQuery, {
        search_settings: { return_summary_row: true },
      })
    ).rejects.toThrow(
      'Exceeded the maximum number of rows set by "max_reporting_rows" (1).'
    );
  });

  it("lets a LIMIT clause bypass the cap", async () => {
    axiosMock.onPost().reply(200, mockStream([{ results: rows }]));

    await expect(
      cappedCustomer(1).query(`${uncappedQuery} LIMIT 2`)
    ).resolves.toHaveLength(2);
  });

  it("returns every row when the result fits the cap", async () => {
    axiosMock.onPost().reply(200, mockStream([{ results: rows }]));

    await expect(cappedCustomer(2).query(uncappedQuery)).resolves.toHaveLength(
      2
    );
  });
});

describe("REST errors that are not GoogleAdsFailures", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  const message =
    "Google Ads API has not been used in project 1 before or it is disabled.";
  const errorInfo = {
    "@type": "type.googleapis.com/google.rpc.ErrorInfo",
    reason: "SERVICE_DISABLED",
    domain: "googleapis.com",
  };
  const serviceDisabled = {
    error: {
      code: 403,
      message,
      status: "PERMISSION_DENIED",
      details: [errorInfo],
    },
  };

  it("throws the API error for search", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(403, serviceDisabled);

    // @ts-expect-error private method
    const error = await customer.search(mockGaqlQuery).catch((e) => e);

    expect(error).not.toBeInstanceOf(errors.GoogleAdsFailure);
    expect(error).toMatchObject({ message, cause: serviceDisabled.error });
  });

  it("keeps the API message for streamed errors", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(403, mockStream([serviceDisabled]));

    const error = await customer.query(mockGaqlQuery).catch((e) => e);

    expect(error).not.toBeInstanceOf(errors.GoogleAdsFailure);
    expect(error).toMatchObject({
      message,
      cause: { details: [errorInfo] },
    });
  });

  it("finds a GoogleAdsFailure that is not the first detail", async () => {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(400, {
      error: {
        ...serviceDisabled.error,
        details: [
          errorInfo,
          {
            "@type": `type.googleapis.com/google.ads.googleads.${googleAdsVersion}.errors.GoogleAdsFailure`,
            errors: [{ message: "Cannot select campaign.bogus." }],
            requestId: "mock-request-id",
          },
        ],
      },
    });

    // @ts-expect-error private method
    const error = await customer.search(mockGaqlQuery).catch((e) => e);

    expect(error).toBeInstanceOf(errors.GoogleAdsFailure);
    expect(error).toMatchObject({ request_id: "mock-request-id" });
  });
});

describe("REST errors and credentials", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  const serviceDisabled = {
    error: {
      code: 403,
      message:
        "Google Ads API has not been used in project 1 before or it is disabled.",
      status: "PERMISSION_DENIED",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.ErrorInfo",
          reason: "SERVICE_DISABLED",
        },
      ],
    },
  };

  async function searchError(reply: (mock: MockAdapter) => void) {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    reply(axiosMock);
    // @ts-expect-error private method
    return customer.search(mockGaqlQuery).catch((e: unknown) => e);
  }

  async function streamError(reply: (mock: MockAdapter) => void) {
    const customer = newCustomer({});
    mockGetAccessToken(customer);
    reply(axiosMock);
    return customer
      .query("SELECT campaign.id FROM campaign")
      .catch((e: unknown) => e);
  }

  it.each([
    [
      "search API error",
      () => searchError((m) => m.onPost().reply(403, serviceDisabled)),
    ],
    [
      "stream API error",
      () =>
        streamError((m) =>
          m.onPost().reply(403, mockStream([serviceDisabled]))
        ),
    ],
    [
      "search network error",
      () => searchError((m) => m.onPost().networkError()),
    ],
    [
      "stream network error",
      () => streamError((m) => m.onPost().networkError()),
    ],
  ])("keeps the access and developer tokens out of a %s", async (_, run) => {
    const shown = inspect(await run(), { depth: 20 });

    expect(shown).not.toContain("mockedAccessTokenHere");
    expect(shown).not.toContain(MOCK_DEVELOPER_TOKEN);
  });

  it("gives search and stream the same error for the same API response", async () => {
    const fromSearch = await searchError((m) =>
      m.onPost().reply(403, serviceDisabled)
    );
    axiosMock.reset();
    const fromStream = await streamError((m) =>
      m.onPost().reply(403, mockStream([serviceDisabled]))
    );

    expect(fromSearch).toEqual(fromStream);
    expect(fromSearch).toMatchObject({
      message: serviceDisabled.error.message,
      cause: serviceDisabled.error,
    });
  });

  it("keeps the error code of a failed request", async () => {
    const error = await searchError((m) => m.onPost().timeout());

    expect(error).toMatchObject({ cause: { code: "ECONNABORTED" } });
    expect(inspect(error, { depth: 20 })).not.toContain(
      "mockedAccessTokenHere"
    );
  });
});

describe("query hooks and the caller's options", () => {
  afterEach(() => {
    jest.resetAllMocks();
    axiosMock.reset();
  });

  it("leaves the options passed to query unchanged", async () => {
    const customer = newCustomer({
      onQueryStart({ editOptions }) {
        editOptions({ validate_only: true });
      },
    });
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, { results: [] });
    const callerOptions: RequestOptions = { page_token: "next-page" };

    await customer.query(mockGaqlQuery, callerOptions);

    expect(callerOptions).toEqual({ page_token: "next-page" });
    expect(JSON.parse(axiosMock.history.post[0].data)).toMatchObject({
      validate_only: true,
    });
  });

  it("leaves the options passed to queryStream unchanged", async () => {
    const customer = newCustomer({
      onStreamStart({ editOptions }) {
        editOptions({
          summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
        });
      },
    });
    mockGetAccessToken(customer);
    axiosMock.onPost().reply(200, mockStream());
    const callerOptions: StreamRequestOptions = {};

    for await (const row of customer.queryStream(mockGaqlQuery, callerOptions))
      row;

    expect(callerOptions).toEqual({});
    expect(JSON.parse(axiosMock.history.post[0].data)).toMatchObject({
      summary_row_setting: enums.SummaryRowSetting.SUMMARY_ROW_ONLY,
    });
  });
});

describe("hook argument types", () => {
  it("types query hooks with search report options and stream hooks with stream report options", () => {
    const onQueryEnd: OnQueryEnd = ({ reportOptions }) => {
      void reportOptions?.page_size;
      void reportOptions?.search_settings?.return_summary_row;
    };
    const onStreamStart: OnStreamStart = ({ reportOptions }) => {
      void reportOptions?.summary_row_setting;
    };

    expect(newCustomer({ onQueryEnd, onStreamStart })).toBeInstanceOf(Customer);
  });
});
