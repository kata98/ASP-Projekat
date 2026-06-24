using Microsoft.AspNetCore.Http;
using ASPBlog.Application.UseCases.DTO;

namespace ASPBlog.Api.DTO
{
    public class AddPostApiDto : AddPostDto
    {
        // Nullable: the cover image is optional. Under <Nullable>enable</Nullable>,
        // a non-nullable IFormFile is treated as [Required] by [ApiController]'s
        // automatic model validation, which 400s requests that omit the file.
        public IFormFile? Image { get; set; }
    }
    public class RegisterApiDto : RegisterDto
    {
        // Nullable: the profile image is optional (see note above).
        public IFormFile? ImagePath { get; set; }
    }
}
