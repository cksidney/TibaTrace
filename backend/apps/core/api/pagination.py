from rest_framework.pagination import PageNumberPagination


class OptionalPageNumberPagination(PageNumberPagination):
    """Preserve the array response for clients that omit the page parameter."""

    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 25

    def get_page_size(self, request):
        if self.page_query_param not in request.query_params:
            return None
        return super().get_page_size(request)
