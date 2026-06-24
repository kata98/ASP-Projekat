using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace ASPBlog.Application.UseCases.DTO.Searches
{
    public class BaseSearch
    {
        // Nullable: keyword is an optional filter. A non-nullable string under
        // <Nullable>enable</Nullable> is treated as [Required] by [ApiController],
        // which 400s every unfiltered request.
        public string? Keyword { get; set; }
    }

    public class PagedSearch
    {
        public int? PerPage { get; set; } = 5;
        public int? Page { get; set; } = 1;
    }

    public class BasePagedSearch : PagedSearch
    {
        public string? Keyword { get; set; }
    }
}
