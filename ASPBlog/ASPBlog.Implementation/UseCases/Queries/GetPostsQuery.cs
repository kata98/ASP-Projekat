using Microsoft.EntityFrameworkCore;
using ASPBlog.Application.UseCases.DTO;
using ASPBlog.Application.UseCases.DTO.Searches;
using ASPBlog.Application.UseCases.Queries;
using ASPBlog.DataAccess;
using System;
using System.Collections.Generic;
using System.Linq;

namespace ASPBlog.Implementation.UseCases.Queries
{
    public class GetPostsQuery : EfUseCase, IGetPostsQuery
    {
        public GetPostsQuery(ASPBlogDbContext context) : base(context)
        {

        }
        public int Id => 4;

        public string Name => "Getting posts";

        public string Description => "";
        

        public PagedResponse<PostsDto> Execute(BasePagedSearch search)
        {
            var query = Context.Posts.AsQueryable();

            if (!string.IsNullOrEmpty(search.Keyword))
            {
                query = query.Where(x => x.Title.Contains(search.Keyword) || x.PostTags.Select(y => y.Tag.Name).Contains(search.Keyword));
            }

            if (search.PerPage == null || search.PerPage < 1)
            {
                search.PerPage = 10;
            }

            if (search.Page == null || search.Page < 1)
            {
                search.Page = 1;
            }

            var toSkip = (search.Page.Value - 1) * search.PerPage.Value;

            var response = new PagedResponse<PostsDto>();

            response.TotalCount = query.Count();

            response.Data = query.Skip(toSkip).Take(search.PerPage.Value).Select(x => new PostsDto
            {
                Id = x.Id,
                Title = x.Title,
                Body = x.Body,
                TagList = x.PostTags.Select(y => y.Tag.Name),
                // Guard against posts with no gradings: LINQ Average() throws
                // "Sequence contains no elements" on an empty set. A freshly
                // created (unrated) post would otherwise crash the whole feed.
                AvgGrade = x.Gradings.Any() ? (double?)x.Gradings.Average(r => r.Grade) : null,
                Images = x.PostImages.Select(z => z.Image.Path)
            }).ToList();

            response.CurrentPage = search.Page.Value;
            response.ItemsPerPage = search.PerPage.Value;

            return response;

        }
    }
}
