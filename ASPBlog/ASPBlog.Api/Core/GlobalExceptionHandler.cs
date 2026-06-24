using FluentValidation;
using Microsoft.AspNetCore.Http;
using ASPBlog.Application.Exceptions;
using ASPBlog.Application.Logging;
using System.Linq;
using System.Threading.Tasks;

namespace ASPBlog.Api.Core
{
    public class GlobalExceptionHandler
    {
        private readonly RequestDelegate _next;
        private readonly IExceptionLoggers _logger;

        public GlobalExceptionHandler(RequestDelegate next, IExceptionLoggers logger)
        {
            _next = next;
            _logger = logger;
        }

        public async Task Invoke(HttpContext httpContext)
        {
            try
            {
                await _next(httpContext);
            }
            catch (System.Exception ex)
            {
                _logger.Log(ex);

                httpContext.Response.ContentType = "application/json";
                object response = null;
                var statusCode = StatusCodes.Status500InternalServerError;

                if (ex is ForbiddenExecutionException)
                {
                    statusCode = StatusCodes.Status403Forbidden;
                }

                // An authenticated-but-not-allowed action (e.g. a Reader viewing another
                // user's profile) throws UnauthorizedAccessException. Without this it fell
                // through to a 500 instead of a clean 403.
                if (ex is UnauthorizedAccessException)
                {
                    statusCode = StatusCodes.Status403Forbidden;
                    response = new { message = "You are not allowed to perform this action." };
                }

                if (ex is EntityNotFoundException)
                {
                    statusCode = StatusCodes.Status404NotFound;
                }

                if (ex is ValidationException e)
                {
                    statusCode = StatusCodes.Status422UnprocessableEntity;
                    // A ValidationException can carry either structured Errors (from
                    // FluentValidation rules) or just a plain Message (when thrown
                    // manually, e.g. "category has posts"). Fall back to Message so the
                    // client never receives an empty error body.
                    var errorMessages = e.Errors.Select(x => x.ErrorMessage).ToList();
                    var flat = errorMessages.Any() ? string.Join(" ", errorMessages) : e.Message;
                    response = new
                    {
                        message = flat,
                        errors = e.Errors.Select(x => new
                        {
                            property = x.PropertyName,
                            error = x.ErrorMessage
                        })
                    };
                }

                if (ex is UseCaseConflictException conflictEx)
                {
                    statusCode = StatusCodes.Status409Conflict;
                    response = new { message = conflictEx.Message };
                }


                httpContext.Response.StatusCode = statusCode;
                if (response != null)
                {
                    // Serialize to real JSON. The previous response.ToString() emitted the
                    // anonymous type's CLR string ("{ errors = ... }"), which is not valid
                    // JSON and left the client unable to show the actual error.
                    await httpContext.Response.WriteAsync(System.Text.Json.JsonSerializer.Serialize(response));
                }
            }
        }
    }
}
